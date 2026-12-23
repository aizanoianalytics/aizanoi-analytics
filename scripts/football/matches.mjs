// Reads the raw match file, lays the updater's season files over it and applies
// the reviewed corrections. Shared by the builder, the Elo study and the updater.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoToDay } from '../../frontend/analytics/football/core.js';
import { ALIASES, ARGENTINA, AUTUMN_FROM, CALENDAR, DISPLAY, EXTRA, LEAGUES, LIMITS, TURNOVER_2020 } from './config.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DATA = path.join(root, 'analytics/football/data');
export const LEAGUE = new Map(LEAGUES.map(([id, name, country, tier]) => [id, { id, name, country, tier }]));

export const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const number = (text) => (text === '' || text === undefined ? null : Number(text));
const inside = (value, [low, high]) => (value !== null && value >= low && value <= high ? value : null);
export const cleanName = (text) => text.trim().replaceAll('\u0092', "'");
export const keptName = (country, rawName) => { const name = cleanName(rawName); return ALIASES[country]?.[name] ?? name; };

export function correctDate(division, iso) {
  if (!EXTRA.has(division)) return iso;
  const [year, month, day] = iso.split('-');
  return Number(day) <= 12 ? `${year}-${day}-${month}` : iso;
}

export function seasonOf(division, iso) {
  const year = Number(iso.slice(0, 4));
  if (division === 'ARG') return ARGENTINA.findLast(([from]) => iso >= from)[1];
  if (CALENDAR[division] && !(iso >= AUTUMN_FROM[division])) {
    const late = CALENDAR[division].find(([season, next]) => iso.slice(0, 4) > season && iso < next && Number(season) === year - 1);
    return late ? late[0] : String(year);
  }
  const turnover = (year === 2020 && TURNOVER_2020[division]) || `${year}-07-01`;
  const start = iso >= turnover ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** CSV text to { header, rows }. The files hold no quotes; blank lines are skipped. */
export function parseCsv(text) {
  const [header, ...rows] = text.split('\n').filter((line) => line.trim()).map((line) => line.trimEnd().split(','));
  return { header, rows };
}

/** The updater's season files as [{ division, season, header, rows }], in a fixed order. */
export function readUpdates(dir = path.join(DATA, 'updates')) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => LEAGUE.has(name)).sort(byText).flatMap((division) => readdirSync(path.join(dir, division)).filter((name) => name.endsWith('.csv')).sort(byText)
    .map((name) => ({ division, season: name.slice(0, -4), ...parseCsv(readFileSync(path.join(dir, division, name), 'utf8')) })));
}

/** Two rows of the same pairing at most this many days apart are the same match. */
export const NEAR = 10;
/**
 * Lay season files over the base rows. A match is the same one when both clubs agree and
 * the dates are at most ten days apart. The newer row wins; its blanks keep the older value.
 */
export function overlay(header, rows, updates) {
  const at = Object.fromEntries(header.map((name, index) => [name, index]));
  const counts = { added: 0, replaced: 0 };
  if (!updates.length) return { rows, counts };
  const wanted = new Set(updates.map(({ division, season }) => `${division}/${season}`));
  const known = new Map();
  const keyOf = (division, season, home, away) => { const { country } = LEAGUE.get(division); return `${division}/${season}|${keptName(country, home)}|${keptName(country, away)}`; };
  for (const row of rows) {
    const season = `${row[at.Division]}/${seasonOf(row[at.Division], row[at.MatchDate])}`;
    if (!wanted.has(season)) continue;
    const key = keyOf(...season.split('/'), row[at.HomeTeam], row[at.AwayTeam]);
    if (!known.has(key)) known.set(key, []);
    known.get(key).push(row);
  }
  const out = [...rows];
  for (const update of updates) {
    const from = header.map((name) => update.header.indexOf(name));
    for (const cells of update.rows) {
      const row = from.map((index) => (index < 0 ? '' : cells[index] ?? ''));
      const day = isoToDay(row[at.MatchDate]);
      const same = (known.get(keyOf(update.division, update.season, row[at.HomeTeam], row[at.AwayTeam])) ?? []).find((item) => !item.used && Math.abs(isoToDay(item[at.MatchDate]) - day) <= NEAR);
      if (same) { same.used = true; row.forEach((value, index) => { if (value !== '') same[index] = value; }); counts.replaced += 1; } else { out.push(row); counts.added += 1; }
    }
  }
  return { rows: out, counts };
}

/** Every match with corrected dates, merged club names and impossible values removed, oldest first. */
export function readMatches({ updates = readUpdates() } = {}) {
  const repairs = { swappedDates: 0, noResult: 0, limited: 0, awarded: 0 };
  const base = parseCsv(readFileSync(path.join(DATA, 'raw/Matches.csv'), 'utf8'));
  const dateAt = base.header.indexOf('MatchDate');
  for (const row of base.rows) {
    const date = correctDate(row[0], row[dateAt]);
    if (date !== row[dateAt]) { repairs.swappedDates += 1; row[dateAt] = date; }
  }
  const { rows, counts } = overlay(base.header, base.rows, updates);
  const FIELD = Object.fromEntries(base.header.map((name, index) => [name, index]));

  const clubs = new Map();
  const clubOf = (country, rawName) => {
    const cleaned = cleanName(rawName);
    const name = keptName(country, rawName);
    const key = `${country}|${name}`;
    let club = clubs.get(key);
    if (!club) { club = { key, country, raw: name, name: DISPLAY[country]?.[name] ?? name, other: new Set(), rows: [], seasons: [] }; clubs.set(key, club); }
    if (cleaned !== name) club.other.add(cleaned);
    if (club.name !== name) club.other.add(name);
    return club;
  };

  const matches = rows.map((cell, order) => {
    const get = (name) => number(cell[FIELD[name]]);
    const limited = (value, ok) => { if (value !== null && !ok) { repairs.limited += 1; return null; } return value; };
    const division = cell[FIELD.Division];
    const { country } = LEAGUE.get(division);
    const date = cell[FIELD.MatchDate];
    const fh = get('FTHome');
    const fa = get('FTAway');
    if (fh === null || fa === null) repairs.noResult += 1;
    const trio = (a, b, c) => {
      const values = [get(a), get(b), get(c)];
      if (values.some((value) => value === null)) return [null, null, null];
      const total = values.reduce((sum, value) => sum + 1 / value, 0);
      const ok = values.every((value) => inside(value, LIMITS.resultOdds) !== null) && (a !== 'OddHome' || inside(total, LIMITS.overround) !== null);
      if (!ok) { repairs.limited += 1; return [null, null, null]; }
      return values;
    };
    const side = (name) => { const value = get(name); return limited(value, inside(value, LIMITS.sideOdds) !== null); };
    const upTo = (name, limit) => { const value = get(name); return limited(value, value !== null && value <= limit); };
    const line = get('HandiSize');
    const time = cell[FIELD.MatchTime];
    const style = ['C_LTH', 'C_LTA', 'C_VHD', 'C_VAD', 'C_HTB', 'C_PHB'].map((name) => { const value = get(name); return value === null ? null : Math.round(value * 100); });
    return {
      order, division, country, date, day: isoToDay(date), season: seasonOf(division, date), home: clubOf(country, cell[FIELD.HomeTeam]), away: clubOf(country, cell[FIELD.AwayTeam]), fh, fa,
      time: time ? Number(time.slice(0, 2) + time.slice(3, 5)) : null,
      values: [
        get('HTHome'), get('HTAway'), null, null,
        ...trio('OddHome', 'OddDraw', 'OddAway'), ...trio('MaxHome', 'MaxDraw', 'MaxAway'), side('Over25'), side('Under25'), side('MaxOver25'), side('MaxUnder25'),
        limited(line, line !== null && Math.abs(line) <= LIMITS.handicap), side('HandiHome'), side('HandiAway'),
        get('HomeShots'), get('AwayShots'), get('HomeTarget'), get('AwayTarget'), upTo('HomeFouls', LIMITS.fouls), upTo('AwayFouls', LIMITS.fouls),
        get('HomeCorners'), get('AwayCorners'), get('HomeYellow'), get('AwayYellow'), upTo('HomeRed', LIMITS.red), upTo('AwayRed', LIMITS.red), ...style,
      ],
    };
  });
  matches.sort((a, b) => byText(a.date, b.date) || (a.time ?? 0) - (b.time ?? 0) || a.order - b.order);
  return { matches, clubs, repairs, overlay: counts };
}

/** Matches grouped into league seasons, with play-off visitors and awarded results marked. */
export function readSeasons(matches) {
  const seasons = new Map();
  for (const match of matches) {
    const key = `${match.division}/${match.season}`;
    if (!seasons.has(key)) seasons.set(key, { division: match.division, season: match.season, order: orderOf(match.division, match.season), list: [] });
    seasons.get(key).list.push(match);
  }
  for (const item of seasons.values()) {
    item.played = new Map();
    for (const { home, away } of item.list) for (const club of [home, away]) item.played.set(club, (item.played.get(club) ?? 0) + 1);
    const counts = [...item.played.values()].sort((a, b) => a - b);
    const median = counts[Math.floor(counts.length / 2)];
    item.visitors = new Set([...item.played].filter(([, count]) => count < median * 0.25).map(([club]) => club));
    // A win to nil with no half-time score or statistics, in a season where nearly every match has a half-time
    // score, was awarded or voided: Belgium books 5-0, Süper Lig 3-0, and Reus's 2019 withdrawal 1-0.
    const halves = item.list.filter(({ values }) => values[0] !== null).length;
    for (const match of item.list) {
      match.awarded = !EXTRA.has(item.division) && halves >= item.list.length * 0.85 && match.values[0] === null && match.values[17] === null && match.fh !== match.fa && match.fh * match.fa === 0;
    }
  }
  return seasons;
}

// Seasons that follow each other differ by exactly one; a season missing from the source leaves a hole.
export const orderOf = (division, season) => (division === 'ARG' ? ARGENTINA.findIndex(([, name]) => name === season) : Number(season.slice(0, 4)));
export const seasonName = (division, order) => (CALENDAR[division] ? String(order) : division === 'ARG' ? ARGENTINA[order][1] : `${order}-${String((order + 1) % 100).padStart(2, '0')}`);
