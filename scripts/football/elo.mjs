// Our own club ratings, computed only from match results. The method is explained in
// analytics/football/ELO.md; the settings below come from scripts/football/study-elo.mjs.
//
// Two separate steps:
//   1. rateLeagues  - one rating pool per country, from league matches only.
//   2. countryScale - how far apart the countries are, from European cup matches only.

import { expected } from '../../frontend/analytics/football/core.js';

export const SETTINGS = Object.freeze({
  k: 12,            // points at stake in one match
  margin: 1,        // extra weight of bigger wins: 1 + margin * ln(goal difference)
  home: 65,         // starting home advantage, in points
  homeStep: 0.4,    // how fast a country's home advantage follows its results
  carry: 0.85,      // share of the gap to the division average that survives the summer
  entry: 40,        // how far below the division average an unknown club starts
  tierGap: 100,     // starting distance between a division and the one below it
  newcomer: 1.5,    // extra weight of a match while a club is new to the ratings
  newcomerGames: 10,
});
export const AVERAGE = 1500;
/** Turns a rating difference into chances; fitted on the training seasons with the settings above. */
export const CHANCES = Object.freeze({ spread: 168.6, draw: 0.6111 });
const LOG = Math.LN10 / 400;

/**
 * Rate every club from league matches, oldest first. `seasons` is the Map from readSeasons.
 * Calls onMatch(match, homeRating, awayRating, homeAdvantage) before each match and
 * onDay(day, ratings) when the date moves on, with every earlier match counted. Returns { ratings, homeAdvantage }: Map(club -> rating) and Map(country -> points).
 */
export function rateLeagues(matches, seasons, tierOf, settings = SETTINGS, { onMatch, onDay } = {}) {
  const s = settings;
  const ratings = new Map();
  const lastOrder = new Map();
  const games = new Map();
  const advantage = new Map();
  const pools = new Map();
  const opened = new Set();
  const mean = (clubs) => clubs.reduce((sum, club) => sum + ratings.get(club), 0) / clubs.length;

  function open(season) {
    const { country, division } = season.list[0];
    const tier = tierOf(division);
    if (!pools.has(country)) { pools.set(country, new Set()); advantage.set(country, s.home); }
    const pool = pools.get(country);
    const members = [...season.played.keys()].filter((club) => !season.visitors.has(club));
    const present = members.filter((club) => ratings.has(club) && season.order - lastOrder.get(club) <= 1);
    const centre = present.length ? mean(present) : AVERAGE - (tier - 1) * s.tierGap;
    // A division seen for the first time starts level; later an unknown club starts below the rest.
    const start = present.length ? centre - s.entry : centre;
    for (const club of members) {
      if (!ratings.has(club)) { ratings.set(club, start); games.set(club, 0); pool.add(club); } else {
        const gap = season.order - lastOrder.get(club);
        // Years outside the data pull a club back towards the level of an unknown one.
        if (gap > 1) ratings.set(club, start + (ratings.get(club) - start) * s.carry ** (2 * (gap - 1)));
        ratings.set(club, centre + (ratings.get(club) - centre) * s.carry);
      }
      lastOrder.set(club, season.order);
    }
    // Keep 1500 as the average club of the country's top division; this moves every club alike.
    if (tier === 1) { const shift = AVERAGE - mean(members); for (const club of pool) ratings.set(club, ratings.get(club) + shift); }
  }

  let day = null;
  for (const match of matches) {
    if (match.day !== day) { onDay?.(match.day, ratings); day = match.day; }
    const key = `${match.division}/${match.season}`;
    if (!opened.has(key)) { opened.add(key); open(seasons.get(key)); }
    const { home, away, country } = match;
    // A play-off guest from a division outside the data has no rating.
    const [rh, ra] = [ratings.get(home), ratings.get(away)];
    if (rh === undefined || ra === undefined) { onMatch?.(match, rh ?? null, ra ?? null, null); continue; }
    const edge = advantage.get(country);
    onMatch?.(match, rh, ra, edge);
    if (match.fh === null || match.fa === null || match.awarded) continue;
    const won = match.fh > match.fa ? 1 : match.fh < match.fa ? 0 : 0.5;
    const miss = won - expected(rh - ra + edge);
    const gap = Math.abs(match.fh - match.fa);
    const step = s.k * (gap > 1 ? 1 + s.margin * Math.log(gap) : 1) * miss;
    const boost = (club) => { const n = games.get(club); games.set(club, n + 1); return 1 + s.newcomer * Math.exp(-n / s.newcomerGames); };
    ratings.set(home, rh + step * boost(home));
    ratings.set(away, ra - step * boost(away));
    advantage.set(country, edge + s.homeStep * miss);
  }
  return { ratings, homeAdvantage: advantage };
}

export const SCALE = Object.freeze({
  halfLife: 3650,   // days after which a cup match counts half
  prior: 150,       // how far apart, in points, two countries are expected to be before any match
  home: 75,         // home advantage in cup matches
  minMatches: 30,   // cup matches in the last five years a country needs to be placed
  maxError: 60,     // largest standard error a placed country may have
  anchor: ['ENG', 'ESP', 'FRA', 'GER', 'ITA'], // level zero is the average of these, so the scale means the same every year
});

/**
 * Country levels on one day, from the cup matches before it. Each match is
 * { day, home: country, away: country, gap: home rating minus away rating, neutral, won: 1 | 0.5 | 0 }.
 * Weighted logistic fit with a normal prior, solved by Newton steps. The average of the anchor
 * countries is zero. Returns Map(country -> { level, error, n, placed }).
 */
export function countryScale(cups, day, settings = SCALE) {
  const used = cups.filter((cup) => cup.day < day && cup.home !== cup.away);
  const names = [...new Set(used.flatMap((cup) => [cup.home, cup.away]))].sort();
  const at = new Map(names.map((name, index) => [name, index]));
  const size = names.length;
  const level = new Array(size).fill(0);
  let inverse = [];
  const weights = used.map((cup) => 0.5 ** ((day - cup.day) / settings.halfLife));
  for (let round = 0; round < 12; round += 1) {
    const slope = level.map((value) => -value / settings.prior ** 2);
    const curve = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (__, j) => (i === j ? 1 / settings.prior ** 2 : 0)));
    used.forEach((cup, index) => {
      const [i, j] = [at.get(cup.home), at.get(cup.away)];
      const p = expected(cup.gap + (cup.neutral ? 0 : settings.home) + level[i] - level[j]);
      const pull = weights[index] * LOG * (cup.won - p);
      const bend = weights[index] * LOG * LOG * p * (1 - p);
      slope[i] += pull; slope[j] -= pull;
      curve[i][i] += bend; curve[j][j] += bend; curve[i][j] -= bend; curve[j][i] -= bend;
    });
    inverse = invert(curve);
    let moved = 0;
    const step = inverse.map((row) => row.reduce((sum, value, index) => sum + value * slope[index], 0));
    step.forEach((value, index) => { level[index] += value; moved = Math.max(moved, Math.abs(value)); });
    if (moved < 1e-6) break;
  }
  const recent = new Array(size).fill(0);
  for (const cup of used) if (day - cup.day <= 1826) { recent[at.get(cup.home)] += 1; recent[at.get(cup.away)] += 1; }
  const enough = names.map((_, index) => recent[index] >= settings.minMatches);
  const base = names.flatMap((name, index) => (settings.anchor.includes(name) ? [index] : []));
  const middle = base.length ? base.reduce((sum, index) => sum + level[index], 0) / base.length : 0;
  return new Map(names.map((name, index) => {
    // Error of this level against the average of the anchor countries.
    const cross = base.length ? base.reduce((sum, other) => sum + inverse[index][other], 0) / base.length : 0;
    const spread = base.length ? base.reduce((sum, a) => sum + base.reduce((inner, b) => inner + inverse[a][b], 0), 0) / base.length ** 2 : 0;
    const error = Math.sqrt(Math.max(0, inverse[index][index] - 2 * cross + spread));
    return [name, { level: level[index] - middle, error, n: recent[index], placed: base.length === settings.anchor.length && enough[index] && error <= settings.maxError }];
  }));
}

function invert(matrix) {
  const size = matrix.length;
  const work = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let pivot = 0; pivot < size; pivot += 1) {
    const head = work[pivot][pivot];
    for (let j = pivot; j < 2 * size; j += 1) work[pivot][j] /= head;
    for (let i = 0; i < size; i += 1) {
      const factor = i === pivot ? 0 : work[i][pivot];
      if (factor) for (let j = pivot; j < 2 * size; j += 1) work[i][j] -= factor * work[pivot][j];
    }
  }
  return work.map((row) => row.slice(size));
}
