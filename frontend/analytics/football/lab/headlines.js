// Opening sentences of the lab pages, built from data like those in ../headlines.js. Pure functions:
// each title must hold for the numbers it was given, and falls back to a plain name when no rule fits.
import { amount } from '../headlines.js';

/** A chance inside a sentence: "a 72%", "an 81%", "a less than 1%". */
export function chanceOf(value) {
  if (value > 0.99 && value < 1) return 'a more than 99%';
  if (value < 0.01) return 'a less than 1%';
  const whole = Math.round(value * 100);
  return `${whole === 8 || whole === 11 || whole === 18 || (whole >= 80 && whole < 90) ? 'an' : 'a'} ${whole}%`;
}

/**
 * First place as seen from one day. `first` and `second`: { name, chance } are the two likeliest winners;
 * `winner` is the club that finished first, or null while the season goes on.
 */
export function simulatorLead({ first, second, winner = null, runs }) {
  const had = winner ? 'had' : 'have';
  if (first.chance === 1) return `${first.name} finished first in all ${runs.toLocaleString('en-GB')} runs`;
  if (first.chance - second.chance < 0.05) return `${first.name} and ${second.name} ${had} almost the same chance of first place`;
  if (first.chance < 0.5) return `No club ${winner ? 'was' : 'is'} more likely than not to finish first; ${first.name} came closest`;
  const chance = `${first.name} ${had} ${chanceOf(first.chance)} chance of first place`;
  return !winner ? chance : winner === first.name ? `${chance}, and took it` : `${chance}, but ${winner} took it`;
}

/** Two club seasons, each { club, season }, and how sure it is that the first one dominated more. */
export function eraLead({ first, second, sure }) {
  const same = first.club === second.club;
  const name = (side) => `${side.club} ${side.season}`;
  const level = Math.max(sure, 1 - sure);
  if (level < 0.6) return same ? `${first.club} in ${first.season} and ${second.season}: too close to call` : `${name(first)} and ${name(second)} are too close to call`;
  const [ahead, behind] = sure >= 0.5 ? [first, second] : [second, first];
  const verb = level < 0.8 ? 'probably dominated' : 'dominated';
  return same ? `${ahead.club} ${verb} more in ${ahead.season} than in ${behind.season}` : `${name(ahead)} ${verb} more than ${name(behind)}`;
}

/** Live standings: rows [{ name, skill, n }]. Below `enough` matches the order is mostly luck. */
export function arenaLead({ rows, open, enough }) {
  if (!rows.length) return open ? 'The first round is open' : 'The first live round is still to come';
  const [first, second] = rows.toSorted((p, q) => q.skill - p.skill);
  const count = Math.max(...rows.map((row) => row.n));
  const after = amount(count, 'match', 'matches');
  if (second && first.skill === second.skill) return `${first.name} and ${second.name} are level after ${after}`;
  if (first.skill <= 0) return `Nobody has beaten the league average after ${after}`;
  return count < enough ? `${first.name} leads after ${after}, too few to trust` : `${first.name} forecasts best after ${after}`;
}

/** One round: rows [{ name, skill }] on the matches scored so far. */
export function roundLead({ title, replay, rows, played, total }) {
  if (!rows.length || played < total) return title;
  const [first, second] = rows.toSorted((p, q) => q.skill - p.skill);
  if (first.skill <= 0 || first.skill === second?.skill) return title;
  return replay ? `${first.name} came closest in this replay` : `${first.name} forecast this round best`;
}

/** Our model against the market, as shares of the league average's error removed. */
export function modelLead({ ours, odds }) {
  if (ours <= 0) return 'Our model does not beat the league average';
  return odds > ours ? 'Our model beats the league average, but not the betting odds' : 'Our model beats the league average and keeps up with the odds';
}
