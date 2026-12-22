// Walks every league through the match model and the Elo ratings, season by
// season, and hands each match to the caller before either learns from it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COL } from '../../../frontend/analytics/football/core.js';
import { ELO, exchange, fromRatings } from '../../../frontend/analytics/football/lab/elo.js';
import { FRESH_BASE, MODEL, replay } from '../../../frontend/analytics/football/lab/model.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DATA = path.join(ROOT, 'frontend/analytics/football/data');
const read = (name) => JSON.parse(readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

export const loadIndex = () => read('index');
export const loadClubs = () => read('clubs');
export const loadSeason = (division, season) => read(`m/${division}/${season}`);

const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
const tidy = (value) => Math.round(value * 1e4) / 1e4;

/**
 * Returns [{ league, season, summary, file, start, end, elo }] in playing order.
 * `start` is what a browser needs to replay the season, `end` the state after
 * it and `elo` the closing ratings with their league goal base.
 * `each(item, match)` receives { row, home, away, base, ignored, elo: { home, away, base, chance } }.
 */
export function walk(index = loadIndex(), each = null) {
  const out = [];
  for (const leagues of Map.groupBy(index.leagues, (league) => league.country).values()) {
    const clubs = new Map(); // slug -> { attack, defence, elo, division }
    const divisions = new Map(leagues.map((league) => [league.id, { base: { ...FRESH_BASE }, elo: { ...FRESH_BASE }, members: [] }]));
    const seasons = leagues.flatMap((league) => league.seasons.map((summary) => ({ league, season: summary[0], summary, file: loadSeason(league.id, summary[0]) })));
    const blocks = [...Map.groupBy(seasons, (item) => item.season).values()].sort((a, b) => a[0].file.rows[0][COL.day] - b[0].file.rows[0][COL.day]);
    for (const block of blocks) {
      // All divisions of a season open before any of them is played.
      for (const item of block) Object.assign(item, open(item, divisions.get(item.league.id), clubs));
      for (const item of block) {
        const division = divisions.get(item.league.id);
        const { ratings, base } = item.elo;
        item.end = replay(item.file, item.start, { each: (match) => {
          const { row, ignored } = match;
          const [h, a] = [row[COL.home], row[COL.away]];
          const { goals, chance } = fromRatings(base, ratings[h], ratings[a]);
          if (each) each(item, { ...match, elo: { home: ratings[h], away: ratings[a], base, chance } });
          if (ignored) return;
          const points = exchange(chance, row[COL.fh], row[COL.fa]);
          ratings[h] += points;
          ratings[a] -= points;
          base.home += ELO.base * (row[COL.fh] - goals[0]);
          base.away += ELO.base * (row[COL.fa] - goals[1]);
        } });
        division.base = item.end.base;
        division.elo = base;
        division.members = item.file.clubs.map(([slug], position) => {
          const { attack, defence } = item.end.clubs[position];
          clubs.set(slug, { attack, defence, elo: ratings[position], division: item.league.id });
          return slug;
        });
        out.push(item);
      }
    }
  }
  return out;
}

const PARTS = [['attack', MODEL.newcomer[0], MODEL.keep, 0], ['defence', MODEL.newcomer[1], MODEL.keep, 0], ['elo', ELO.newcomer, ELO.keep, 1500]];

function open(item, division, clubs) {
  const known = division.members.map((slug) => clubs.get(slug));
  const last = new Set(division.members);
  const value = (slug) => PARTS.map(([part, gap, keep, blank]) => {
    const level = known.length ? mean(known.map((club) => club[part])) : blank;
    const entry = known.length ? level + gap : blank;
    const own = clubs.get(slug);
    if (!own) return entry;
    if (own.division === item.league.id) return last.has(slug) ? own[part] : (own[part] + entry) / 2;
    return keep * own[part] + (1 - keep) * level;
  });
  const rated = item.file.clubs.map(([slug]) => value(slug));
  return {
    start: { base: [division.base.home, division.base.away, division.base.shot].map(tidy), clubs: rated.map(([attack, defence]) => [tidy(attack), tidy(defence)]) },
    elo: { ratings: rated.map((row) => row[2]), base: { ...division.elo } },
  };
}
