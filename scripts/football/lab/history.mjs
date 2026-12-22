// Walks every league through the match model, season by season, and hands each
// match to the caller before the model learns from it. The Elo forecast beside
// it comes from ../elo.mjs, which owns the ratings.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COL, chances } from '../../../frontend/analytics/football/core.js';
import { FRESH_BASE, MODEL, replay } from '../../../frontend/analytics/football/lab/model.js';
import { CHANCES, rateLeagues } from '../elo.mjs';
import { LEAGUE, readMatches, readSeasons } from '../matches.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DATA = path.join(ROOT, 'frontend/analytics/football/data');
const read = (name) => JSON.parse(readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

export const loadIndex = () => read('index');
export const loadClubs = () => read('clubs');
export const loadSeason = (division, season) => read(`m/${division}/${season}`);

const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
const tidy = (value) => Math.round(value * 1e4) / 1e4;

const named = ([home, draw, away]) => ({ home, draw, away });
const matchKey = (division, season, day, home, away) => `${division}/${season}/${day}/${home}/${away}`;

/** Elo chances before every match, and the ratings after the last one. Clubs go by their shown name. */
function eloForecasts() {
  const { matches } = readMatches();
  const before = new Map();
  const { ratings, homeAdvantage } = rateLeagues(matches, readSeasons(matches), (division) => LEAGUE.get(division).tier, undefined, {
    onMatch: ({ division, season, day, home, away }, rh, ra, edge) => { if (rh !== null && ra !== null) before.set(matchKey(division, season, day, home.name, away.name), named(chances(rh - ra + edge, CHANCES))); },
  });
  const now = new Map([...ratings].map(([club, value]) => [`${club.country}|${club.name}`, value]));
  return {
    before,
    /** Chances for a match that has not been played, or null when a club has no rating yet. */
    next(country, home, away) {
      const [rh, ra] = [now.get(`${country}|${home}`), now.get(`${country}|${away}`)];
      return rh === undefined || ra === undefined ? null : named(chances(rh - ra + homeAdvantage.get(country), CHANCES));
    },
  };
}

/**
 * Returns { seasons, elo }. `seasons` lists { league, season, summary, file, start, end } in playing
 * order: `start` is what a browser needs to replay the season, `end` the state after it.
 * `each(item, match)` receives { row, position, home, away, base, ignored, elo }, all from before the match.
 */
export function walk(index = loadIndex(), each = null) {
  const seasons = [];
  const elo = eloForecasts();
  for (const leagues of Map.groupBy(index.leagues, (league) => league.country).values()) {
    const clubs = new Map(); // slug -> { attack, defence, division }
    const divisions = new Map(leagues.map((league) => [league.id, { base: { ...FRESH_BASE }, members: [] }]));
    const played = leagues.flatMap((league) => league.seasons.map((summary) => ({ league, season: summary[0], summary, file: loadSeason(league.id, summary[0]) })));
    const blocks = [...Map.groupBy(played, (item) => item.season).values()].sort((a, b) => a[0].file.rows[0][COL.day] - b[0].file.rows[0][COL.day]);
    for (const block of blocks) {
      // All divisions of a season open before any of them is played.
      for (const item of block) item.start = open(item, divisions.get(item.league.id), clubs);
      for (const item of block) {
        const division = divisions.get(item.league.id);
        const name = (club) => item.file.clubs[club][1];
        item.end = replay(item.file, item.start, { each: each && ((match) => each(item, { ...match, elo: elo.before.get(matchKey(item.league.id, item.season, match.row[COL.day], name(match.row[COL.home]), name(match.row[COL.away]))) ?? null })) });
        division.base = item.end.base;
        division.members = item.file.clubs.map(([slug], position) => {
          const { attack, defence } = item.end.clubs[position];
          clubs.set(slug, { attack, defence, division: item.league.id });
          return slug;
        });
        seasons.push(item);
      }
    }
  }
  return { seasons, elo };
}

const PARTS = [['attack', MODEL.newcomer[0]], ['defence', MODEL.newcomer[1]]];

function open(item, division, clubs) {
  const known = division.members.map((slug) => clubs.get(slug));
  const last = new Set(division.members);
  const value = (slug) => PARTS.map(([part, gap]) => {
    const level = known.length ? mean(known.map((club) => club[part])) : 0;
    const entry = known.length ? level + gap : 0;
    const own = clubs.get(slug);
    if (!own) return entry;
    if (own.division === item.league.id) return last.has(slug) ? own[part] : (own[part] + entry) / 2;
    return MODEL.keep * own[part] + (1 - MODEL.keep) * level;
  });
  return { base: [division.base.home, division.base.away, division.base.shot].map(tidy), clubs: item.file.clubs.map(([slug]) => value(slug).map(tidy)) };
}
