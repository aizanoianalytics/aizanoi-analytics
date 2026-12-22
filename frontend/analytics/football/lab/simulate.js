// Season simulator: plays the matches that are left many times and counts where
// every club finishes. Pure and seeded: the same input gives the same answer.
import { COL } from '../core.js';
import { SPREAD, lowScore, MODEL } from './model.js';

/** Small seeded generator (mulberry32) returning numbers in [0, 1). */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Matches still to play after day `until`. In a home-and-away league every club
 * hosts every other club once, so they follow from the matches already played;
 * their dates do not, and the simulation does not need them.
 */
export function remaining(season, until) {
  const size = season.clubs.length;
  const done = new Set();
  for (const row of season.rows) if (row[COL.day] <= until && row[COL.fh] != null) done.add(row[COL.home] * size + row[COL.away]);
  const left = [];
  for (let home = 0; home < size; home += 1) for (let away = 0; away < size; away += 1) if (home !== away && !done.has(home * size + away)) left.push([home, away]);
  return left;
}

/**
 * Orders clubs by points and the league's tie-break rule.
 *   goals: goal difference, goals scored
 *   direct: points, goal difference and goals in the matches between the level clubs once all are played, then goals
 *   wins: matches won, goal difference, goals scored
 * `score(home, away)` gives [goals home, goals away] of a played or simulated match.
 */
export function rank({ points, scored, conceded, wins }, rule, score, chance) {
  const size = points.length;
  const order = Array.from({ length: size }, (_, club) => club);
  const luck = Float64Array.from({ length: size }, chance);
  const overall = (a, b) => scored[b] - conceded[b] - (scored[a] - conceded[a]) || scored[b] - scored[a] || luck[a] - luck[b];
  if (rule === 'wins') return order.sort((a, b) => points[b] - points[a] || wins[b] - wins[a] || overall(a, b));
  order.sort((a, b) => points[b] - points[a] || overall(a, b));
  if (rule !== 'direct') return order;
  for (let from = 0; from < size;) {
    let to = from + 1;
    while (to < size && points[order[to]] === points[order[from]]) to += 1;
    if (to - from > 1) {
      const level = order.slice(from, to);
      // During a season the matches between level clubs count only once they have all been played.
      if (level.some((home) => level.some((away) => home !== away && !score(home, away)))) { from = to; continue; }
      const mini = new Map(level.map((club) => [club, [0, 0, 0]]));
      for (const home of level) for (const away of level) {
        if (home === away) continue;
        const [i, j] = score(home, away);
        const [mine, theirs] = [mini.get(home), mini.get(away)];
        mine[0] += i > j ? 3 : i === j ? 1 : 0;
        theirs[0] += j > i ? 3 : i === j ? 1 : 0;
        mine[1] += i - j; theirs[1] += j - i;
        mine[2] += i; theirs[2] += j;
      }
      level.sort((a, b) => { const [p, q] = [mini.get(a), mini.get(b)]; return q[0] - p[0] || q[1] - p[1] || q[2] - p[2] || overall(a, b); });
      order.splice(from, level.length, ...level);
    }
    from = to;
  }
  return order;
}

/** Table of the matches played up to and including day `until`. */
export function table(season, until, rule, deductions = {}) {
  const size = season.clubs.length;
  const line = { points: new Int32Array(size), scored: new Int32Array(size), conceded: new Int32Array(size), wins: new Int32Array(size), played: new Int32Array(size) };
  const results = new Map();
  season.clubs.forEach(([slug], club) => { line.points[club] -= deductions[slug] ?? 0; });
  for (const row of season.rows) {
    const [day, , home, away, i, j] = row;
    if (day > until || i == null || j == null) continue;
    book(line, home, away, i, j);
    results.set(home * size + away, [i, j]);
  }
  return { ...line, results, order: rank(line, rule, (home, away) => results.get(home * size + away), () => 0) };
}

function book(line, home, away, i, j) {
  line.scored[home] += i; line.conceded[home] += j;
  line.scored[away] += j; line.conceded[away] += i;
  if (i > j) { line.points[home] += 3; line.wins[home] += 1; } else if (j > i) { line.points[away] += 3; line.wins[away] += 1; } else { line.points[home] += 1; line.points[away] += 1; }
  if (line.played) { line.played[home] += 1; line.played[away] += 1; }
}

/**
 * A simulation that can run in slices, so that a page stays responsive.
 * `state` is the model state on day `until` (see replay in model.js).
 *
 * Ratings are estimates and clubs change during a season, so each run first
 * moves every club's attack and defence by a random amount. Its size grows with
 * the share of the season that is left. It was set so that final points
 * landed as widely as the simulator says they should (see the build script).
 */
export function simulation({ season, state, until, rule, deductions = {}, seed = 1, spread = SPREAD }) {
  const size = season.clubs.length;
  const start = table(season, until, rule, deductions);
  const left = remaining(season, until);
  const share = left.length / (size * (size - 1));
  const width = Math.sqrt(spread.now ** 2 + spread.drift ** 2 * share);
  const random = seeded(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const goals = (mean) => { const limit = Math.exp(-mean); let n = 0; let p = random(); while (p > limit) { n += 1; p *= random(); } return n; };

  const positions = Array.from({ length: size }, () => new Uint32Array(size));
  const total = new Float64Array(size);
  const squares = new Float64Array(size);
  let runs = 0;
  const attack = new Float64Array(size);
  const defence = new Float64Array(size);
  const drawn = left.map(() => [0, 0]);
  const slot = new Map(left.map(([home, away], index) => [home * size + away, index]));
  const score = (home, away) => { const key = home * size + away; return start.results.get(key) ?? drawn[slot.get(key)]; };

  const once = () => {
    const line = { points: start.points.slice(), scored: start.scored.slice(), conceded: start.conceded.slice(), wins: start.wins.slice() };
    for (let club = 0; club < size; club += 1) {
      attack[club] = Math.exp(state.clubs[club].attack + width * normal());
      defence[club] = Math.exp(-state.clubs[club].defence + width * normal());
    }
    const [baseHome, baseAway] = [Math.exp(state.base.home), Math.exp(state.base.away)];
    left.forEach(([home, away], index) => {
      const [x, y] = [baseHome * attack[home] * defence[away], baseAway * attack[away] * defence[home]];
      const most = Math.max(1 + x * -MODEL.rho * y, 1 - MODEL.rho);
      let i;
      let j;
      // Draw independent scores and keep them as often as the low-score correction asks for.
      do { i = goals(x); j = goals(y); } while (random() * most > lowScore(i, j, x, y));
      drawn[index][0] = i; drawn[index][1] = j;
      book(line, home, away, i, j);
    });
    rank(line, rule, score, random).forEach((club, position) => { positions[club][position] += 1; });
    for (let club = 0; club < size; club += 1) { total[club] += line.points[club]; squares[club] += line.points[club] ** 2; }
    runs += 1;
  };

  return {
    left, start,
    run(count) { for (let n = 0; n < count; n += 1) once(); return this.result(); },
    result: () => ({
      runs, left: left.length, points: Array.from(start.points), played: Array.from(start.played), order: start.order,
      mean: Array.from(total, (value) => value / runs), sd: Array.from(squares, (value, club) => Math.sqrt(Math.max(0, value / runs - (total[club] / runs) ** 2))),
      positions: positions.map((row) => Array.from(row, (value) => value / runs)),
    }),
  };
}

/** Chance of finishing between two places (1 is top), from one club's position chances. */
export const between = (chances, from, to) => chances.slice(from - 1, to).reduce((sum, value) => sum + value, 0);
