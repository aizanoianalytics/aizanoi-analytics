// Strength of every club in one season, judged only by that season's results.
//
// Goals follow exp(base + attack - opponent's defence). Attack and defence are
// centred on the league's average club and pulled towards it (a normal prior
// of width PRIOR), so that a short or lopsided schedule cannot make a giant.
import { COL } from '../../../frontend/analytics/football/core.js';

export const PRIOR = 0.25;

/** Solve A x = b and invert A (symmetric, positive definite) by Gauss-Jordan elimination. */
function invert(matrix) {
  const size = matrix.length;
  const work = matrix.map((row, i) => [...row, ...Array.from({ length: size }, (_, j) => Number(i === j))]);
  for (let i = 0; i < size; i += 1) {
    let best = i;
    for (let k = i + 1; k < size; k += 1) if (Math.abs(work[k][i]) > Math.abs(work[best][i])) best = k;
    [work[i], work[best]] = [work[best], work[i]];
    const scale = work[i][i];
    for (let j = 0; j < 2 * size; j += 1) work[i][j] /= scale;
    for (let k = 0; k < size; k += 1) {
      const factor = work[k][i];
      if (k === i || factor === 0) continue;
      for (let j = 0; j < 2 * size; j += 1) work[k][j] -= factor * work[i][j];
    }
  }
  return work.map((row) => row.slice(size));
}

/**
 * rows: season-file rows; skip: row positions to leave out.
 * Returns { home, away, clubs: [{ attack, defence, net, error }] } where net is
 * the expected goal margin against the league's average club on neutral ground
 * and error its standard error.
 */
export function seasonStrength(size, rows, { skip = [], prior = PRIOR } = {}) {
  const left = new Set(skip);
  const games = rows.filter((row, position) => !left.has(position) && row[COL.fh] != null && row[COL.fa] != null);
  const count = 2 * size + 2; // attack 0.., defence size.., home base, away base
  const [H, A] = [2 * size, 2 * size + 1];
  const x = new Float64Array(count);
  const mean = (at) => Math.log(Math.max(0.2, games.reduce((sum, row) => sum + row[at], 0) / games.length));
  x[H] = mean(COL.fh);
  x[A] = mean(COL.fa);
  const weight = 1 / prior ** 2;
  let inverse;
  for (let round = 0; round < 30; round += 1) {
    const slope = new Float64Array(count);
    const curve = Array.from({ length: count }, () => new Float64Array(count));
    for (let i = 0; i < 2 * size; i += 1) { slope[i] = -weight * x[i]; curve[i][i] = weight; }
    for (const row of games) {
      for (const [scorer, keeper, base, goals] of [[row[COL.home], row[COL.away], H, row[COL.fh]], [row[COL.away], row[COL.home], A, row[COL.fa]]]) {
        const parts = [[scorer, 1], [size + keeper, -1], [base, 1]];
        const expected = Math.exp(x[base] + x[scorer] - x[size + keeper]);
        for (const [i, p] of parts) {
          slope[i] += p * (goals - expected);
          for (const [j, q] of parts) curve[i][j] += p * q * expected;
        }
      }
    }
    inverse = invert(curve);
    let biggest = 0;
    const move = inverse.map((row) => row.reduce((sum, value, j) => sum + value * slope[j], 0));
    move.forEach((value, i) => { x[i] += value; biggest = Math.max(biggest, Math.abs(value)); });
    if (biggest < 1e-9) break;
  }
  const centre = (from) => { let sum = 0; for (let i = 0; i < size; i += 1) sum += x[from + i]; return sum / size; };
  const [midAttack, midDefence] = [centre(0), centre(size)];
  // Centring moves the league's average level into the base, so forecasts do not change.
  const shift = midAttack - midDefence;
  const level = Math.exp((x[H] + x[A]) / 2 + shift);
  const clubs = Array.from({ length: size }, (_, club) => {
    const attack = x[club] - midAttack;
    const defence = x[size + club] - midDefence;
    const [forGoals, against] = [level * Math.exp(attack), level * Math.exp(-defence)];
    // Error of (attack part + defence part) by the delta method, ignoring the small error of the centre.
    const variance = forGoals ** 2 * inverse[club][club] + against ** 2 * inverse[size + club][size + club] + 2 * forGoals * against * inverse[club][size + club];
    return { attack, defence, net: forGoals - against, error: Math.sqrt(variance) };
  });
  return { home: x[H] + shift, away: x[A] + shift, clubs };
}
