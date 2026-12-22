// Prediction-arena rules shared by the pages, the runner and the tests.
import { SIDES, happened, logLoss, pick, rps } from './score.js';

export const LIMIT = Object.freeze({ low: 0.01, high: 0.98, sum: 0.011 });
/** Fewer scored matches than this and a place in the standings is mostly luck. */
export const SETTLED_AFTER = 100;
/** The entrant every score is measured against. */
export const YARDSTICK = 'league-average';

const THIRDS = Object.freeze({ home: 1 / 3, draw: 1 / 3, away: 1 / 3 });

/** What is wrong with one forecast, or null. */
export function fault(chance) {
  for (const side of SIDES) {
    if (typeof chance?.[side] !== 'number' || !Number.isFinite(chance[side])) return `${side} is not a number`;
    if (chance[side] < LIMIT.low || chance[side] > LIMIT.high) return `${side} is outside ${LIMIT.low} to ${LIMIT.high}`;
  }
  const total = chance.home + chance.draw + chance.away;
  return Math.abs(total - 1) > LIMIT.sum ? `the chances add up to ${total.toFixed(3)}` : null;
}

/** Scale a valid forecast to add up to exactly 1. */
export const scaled = (chance) => { const total = chance.home + chance.draw + chance.away; return { home: chance.home / total, draw: chance.draw / total, away: chance.away / total }; };

/**
 * Score one round. `sheets` are prediction files, `results` maps a match id to
 * [goals home, goals away] or to 'void'. An entrant that took part but left a
 * match out, or sent it after kick-off, is scored as if it had given each side
 * a third: nobody gains by skipping hard matches.
 */
export function scoreRound(round, sheets, results) {
  const lines = [];
  for (const sheet of sheets) {
    const given = new Map(sheet.predictions.map((item) => [item.match, item]));
    for (const match of round.matches) {
      const result = results?.[match.id];
      if (!Array.isArray(result)) continue;
      const own = given.get(match.id);
      const intime = Boolean(own) && (round.kind === 'replay' || Date.parse(sheet.recordedAt) < Date.parse(match.kickoff));
      const chance = intime ? scaled(own) : THIRDS;
      const side = happened(...result);
      lines.push({ round: round.id, match: match.id, entrant: sheet.entrant, missed: !intime, rps: rps(chance, side), log: logLoss(chance, side), hit: intime && pick(chance) === side });
    }
  }
  return lines;
}

/**
 * Standings over scored lines. Entrants can join at any time, so each one is
 * compared with the yardstick on the matches it was scored on: skill is the
 * share of the yardstick's RPS that it removes. Above zero beats the yardstick.
 */
export function standings(lines) {
  const measure = new Map(lines.filter((line) => line.entrant === YARDSTICK).map((line) => [`${line.round}/${line.match}`, line.rps]));
  return [...Map.groupBy(lines, (line) => line.entrant)].map(([entrant, own]) => {
    const n = own.length;
    const mean = (key) => own.reduce((sum, line) => sum + Number(line[key]), 0) / n;
    const paired = own.filter((line) => measure.has(`${line.round}/${line.match}`));
    const base = paired.reduce((sum, line) => sum + measure.get(`${line.round}/${line.match}`), 0);
    return { entrant, n, rounds: new Set(own.map((line) => line.round)).size, missed: own.filter((line) => line.missed).length, rps: mean('rps'), log: mean('log'), hits: mean('hit'), skill: base ? 1 - paired.reduce((sum, line) => sum + line.rps, 0) / base : null };
  }).sort((a, b) => (b.skill ?? -Infinity) - (a.skill ?? -Infinity) || a.rps - b.rps || (a.entrant < b.entrant ? -1 : 1));
}
