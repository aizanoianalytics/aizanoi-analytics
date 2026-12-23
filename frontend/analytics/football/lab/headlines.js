// Opening sentences of the lab pages, built from data like those in ../headlines.js. Pure functions:
// each title must hold for the numbers it was given, and falls back to a plain name when no rule fits.
import { amount } from '../headlines.js';

/** Below this the time machine says "too close to call"; from `sure` it drops the "probably". */
export const LIMITS = Object.freeze({ close: 0.6, sure: 0.95, likely: 0.9, even: 0.05 });

/** A chance inside a sentence. */
export const chanceText = (value) => (value > 0 && value < 0.01 ? 'under 1%' : value > 0.99 && value < 1 ? 'over 99%' : `${Math.round(value * 100)}%`);

/**
 * First place as seen from one day. `first` and `second`: { name, chance } are the two likeliest winners;
 * `winner` is the club that finished first, or null while the season goes on; `date` is null before the first match.
 */
export function simulatorLead({ first, second, winner = null, date = null }) {
  const when = date ? `On ${date}` : 'Before the first match';
  const were = winner ? 'were' : 'are';
  if (first.chance - second.chance < LIMITS.even) return `${first.name} and ${second.name} ${winner ? 'had' : 'have'} almost equal chances`;
  if (winner && winner !== first.name) return `${when} ${first.name} were favourites, but ${winner} finished first`;
  if (first.chance >= LIMITS.likely) return `${first.name} ${were} all but certain to finish first`;
  return `${first.name} ${were} favourites, at ${chanceText(first.chance)}`;
}

/** Two club seasons, each { club, season }, and how sure it is that the first one dominated more. */
export function eraLead({ first, second, sure }) {
  const level = Math.max(sure, 1 - sure);
  if (level < LIMITS.close) return 'Too close to call';
  const ahead = sure >= 0.5 ? first : second;
  const who = first.club === second.club ? `The ${ahead.season} side` : `${ahead.club} ${ahead.season}`;
  return `${who} ${level >= LIMITS.sure ? 'dominated' : 'probably dominated'} their league more`;
}

/** Live standings: rows [{ name, skill, n }]. Below `enough` matches the order is mostly luck. */
export function arenaLead({ rows, open, enough }) {
  if (!rows.length) return open ? 'The first round is waiting for its results' : 'No live round has been played yet';
  const [first, second] = rows.toSorted((p, q) => q.skill - p.skill);
  const count = Math.max(...rows.map((row) => row.n));
  const after = amount(count, 'match', 'matches');
  if (count < enough) return `${after} in, the order is mostly luck`;
  if (second && first.skill === second.skill) return `${first.name} and ${second.name} are level after ${after}`;
  return first.skill > 0 ? `${first.name} forecast best so far` : 'Nobody beats the league average so far';
}

/** One round: rows [{ name, skill }] on the matches scored so far. */
export function roundLead({ rows, done, total }) {
  if (!done) return 'The matches are still to be played';
  const [first, second] = rows.toSorted((p, q) => q.skill - p.skill);
  if (done < total) return `${done} of ${amount(total, 'match', 'matches')} played`;
  if (second && first.skill === second.skill) return `${first.name} and ${second.name} scored the same`;
  return first.skill > 0 ? `${first.name} forecast these matches best` : 'Nobody beat the league average here';
}

/** Our model against the market, as average errors. */
export function modelLead({ ours, odds, average }) {
  if (ours >= average) return 'Our model does not beat the league average';
  return ours > odds ? 'Our model is good, but the odds are better' : 'Our model keeps up with the betting odds';
}
