// Pure football rules shared by the data builder, the pages and the tests.
// No DOM, no network, no storage.

const DAY = 86400000;
const EPOCH = Date.UTC(2000, 0, 1);

/** Column positions of one match row in a season file. Trailing blanks are cut off. */
export const COL = Object.freeze({
  day: 0, time: 1, home: 2, away: 3, fh: 4, fa: 5, hh: 6, ha: 7, eh: 8, ea: 9,
  o1: 10, ox: 11, o2: 12, m1: 13, mx: 14, m2: 15, over: 16, under: 17, mover: 18, munder: 19, line: 20, lineH: 21, lineA: 22,
  sh: 23, sa: 24, th: 25, ta: 26, foh: 27, foa: 28, ch: 29, ca: 30, yh: 31, ya: 32, rh: 33, ra: 34, style: 35,
});

/** Column positions of one league-season row in trends.json. */
export const TREND = Object.freeze({
  league: 0, season: 1, n: 2, goalsH: 3, goalsA: 4, hw: 5, d: 6, aw: 7, btts: 8, over25: 9,
  shotsN: 10, shots: 11, targetN: 12, target: 13, foulsN: 14, fouls: 15, cornersN: 16, corners: 17, yellowN: 18, yellow: 19, redN: 20, red: 21,
  oddsN: 22, favWins: 23, margin: 24,
});

export const dayToIso = (day) => new Date(EPOCH + day * DAY).toISOString().slice(0, 10);
export const isoToDay = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - EPOCH) / DAY);

/** Elo snapshots fall on the 1st and 15th of each month, counted from 2000-07-01. */
export function snapToIso(index) {
  const month = 6 + Math.floor(index / 2);
  return `${2000 + Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, '0')}-${index % 2 ? '15' : '01'}`;
}

/** The latest snapshot on or before a date. */
export function isoToSnap(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return ((year - 2000) * 12 + month - 7) * 2 + (day >= 15 ? 1 : 0);
}

export const seasonLabel = (season) => String(season).replace('-', '–');

const blankLine = (club) => ({ club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] });

/**
 * League table computed from match rows: three points for a win, then goal
 * difference, goals scored and club order. `skip` holds play-off row numbers.
 */
export function standings(count, rows, { venue = 'all', half = false, skip = [], until = Infinity } = {}) {
  const lines = Array.from({ length: count }, (_, club) => blankLine(club));
  const skipped = new Set(skip);
  rows.forEach((row, index) => {
    if (skipped.has(index) || row[COL.day] > until) return;
    const home = half ? row[COL.hh] : row[COL.fh];
    const away = half ? row[COL.ha] : row[COL.fa];
    if (home == null || away == null) return;
    if (venue !== 'away') add(lines[row[COL.home]], home, away, index);
    if (venue !== 'home') add(lines[row[COL.away]], away, home, index);
  });
  return lines.filter((line) => line.p > 0)
    .sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.club - b.club);
}

function add(line, scored, conceded, index) {
  const result = scored > conceded ? 'W' : scored < conceded ? 'L' : 'D';
  line.p += 1;
  line.gf += scored;
  line.ga += conceded;
  if (result === 'W') { line.w += 1; line.pts += 3; } else if (result === 'D') { line.d += 1; line.pts += 1; } else line.l += 1;
  line.form.push([result, index]);
}

/** Win probabilities implied by 1X2 odds, with the bookmaker margin removed proportionally. */
export function implied(home, draw, away) {
  if (home == null || draw == null || away == null) return null;
  const total = 1 / home + 1 / draw + 1 / away;
  return { home: 1 / home / total, draw: 1 / draw / total, away: 1 / away / total, margin: total - 1 };
}

/** Expected score (win 1, draw 0.5) for a rating difference. */
export const expected = (difference) => 1 / (1 + 10 ** (-difference / 400));

/**
 * Chances [home win, draw, away win] for a rating difference: home rating minus away rating plus home
 * advantage. `spread` and `draw` are the fitted values in elo/current.json.
 */
export function chances(difference, { spread, draw }) {
  const x = difference / spread;
  const home = 1 / (1 + Math.exp(draw - x));
  const away = 1 / (1 + Math.exp(draw + x));
  return [home, 1 - home - away, away];
}

/** Which side the odds make favourite: 'H', 'A' or null when level. */
export const favourite = (home, away) => (home == null || away == null || home === away ? null : home < away ? 'H' : 'A');

export const outcome = (home, away) => (home == null || away == null ? null : home > away ? 'H' : home < away ? 'A' : 'D');

/** Head-to-head totals from one club's own match rows ([season, day, opponent, atHome, scored, conceded]). */
export function headToHead(rows, opponent) {
  const games = rows.filter((row) => row[2] === opponent);
  const total = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, home: [0, 0, 0], away: [0, 0, 0], games };
  for (const [, , , atHome, scored, conceded] of games) {
    if (scored == null) continue;
    const slot = scored > conceded ? 0 : scored === conceded ? 1 : 2;
    total.p += 1;
    total.gf += scored;
    total.ga += conceded;
    total[['w', 'd', 'l'][slot]] += 1;
    (atHome ? total.home : total.away)[slot] += 1;
  }
  return total;
}

/** Expand a club's Elo segments ([[first snapshot, [ratings]]]) to [snapshot, rating] points. */
export function eloPoints(segments) {
  return segments.flatMap(([first, values]) => values.map((value, offset) => [first + offset, value]));
}

/** Longest runs in one club's rows; a missing result or a `breaks` season ends a run. */
export function longestRuns(rows, breaks = new Set()) {
  const tests = { wins: (r) => r > 0, unbeaten: (r) => r >= 0, winless: (r) => r <= 0, losses: (r) => r < 0 };
  const best = {};
  for (const [name, test] of Object.entries(tests)) {
    let length = 0;
    let start = null;
    let previous = null;
    best[name] = { length: 0, from: null, to: null };
    for (const row of rows) {
      const [season, day, , , scored, conceded] = row;
      if (previous !== null && season !== previous && (breaks.has(season) || breaks.has(previous))) length = 0;
      previous = season;
      if (scored == null || !test(scored - conceded)) { length = 0; continue; }
      if (length === 0) start = day;
      length += 1;
      if (length > best[name].length) best[name] = { length, from: start, to: day };
    }
  }
  return best;
}

/** Search key: lower case, no accents, Turkish dotless i folded. */
export const fold = (text) => String(text).toLocaleLowerCase('en').replaceAll('ı', 'i').replaceAll('ß', 'ss').replaceAll('ł', 'l').replaceAll('ø', 'o')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export const slugify = (text) => fold(text).replaceAll(' ', '-');

/** Permanent match key inside a season: date plus both clubs. */
export const matchKey = (iso, home, away) => `${iso}_${home}_${away}`;
