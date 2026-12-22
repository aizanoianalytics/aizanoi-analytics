// Scoring rules for 1X2 forecasts, shared by the arena, the backtest and the tests.

export const SIDES = Object.freeze(['home', 'draw', 'away']);

/** Which side happened. */
export const happened = (goalsHome, goalsAway) => (goalsHome > goalsAway ? 'home' : goalsHome < goalsAway ? 'away' : 'draw');

/** Ranked probability score: 0 is perfect, 1 is the worst. A near miss (draw for a home win) costs less than a far one. */
export function rps(chance, result) {
  const first = chance.home - (result === 'home');
  const second = chance.home + chance.draw - (result !== 'away');
  return (first ** 2 + second ** 2) / 2;
}

/** Log loss in nats: 0 is perfect; giving each side a third costs 1.0986. */
export const logLoss = (chance, result) => -Math.log(chance[result]);

/** The side with the highest chance; null when two sides share it. */
export function pick(chance) {
  const top = Math.max(chance.home, chance.draw, chance.away);
  const best = SIDES.filter((side) => chance[side] === top);
  return best.length === 1 ? best[0] : null;
}

export class Tally {
  constructor() { this.n = 0; this.rps = 0; this.log = 0; this.hits = 0; }

  add(chance, result) {
    this.n += 1;
    this.rps += rps(chance, result);
    this.log += logLoss(chance, result);
    this.hits += pick(chance) === result;
  }

  get mean() { return this.n ? { n: this.n, rps: this.rps / this.n, log: this.log / this.n, hits: this.hits / this.n } : { n: 0, rps: null, log: null, hits: null }; }
}
