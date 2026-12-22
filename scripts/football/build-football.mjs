// Builds the static football-centre data from the raw CSV files.
//
//   node scripts/football/build-football.mjs          write frontend/analytics/football/data
//   node scripts/football/build-football.mjs --check  fail when the committed files are stale
//
// Deterministic: same CSV files and config in, same bytes out. No network.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COL, eloPoints, favourite, fold, implied, isoToDay, isoToSnap, longestRuns, outcome, slugify, snapToIso, standings } from '../../frontend/analytics/football/core.js';
import { ALIASES, ARGENTINA, CALENDAR, COUNTRIES, DISPLAY, ELO_ALIASES, ELO_LAST_ORIGINAL, ELO_SEED_LIMIT, EXTRA, FORMAT_NOTES, LEAGUES, LIMITS, ROUND_ROBIN, TURNOVER_2020 } from './config.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = path.join(root, 'analytics/football/data/raw');
const OUT = path.join(root, 'frontend/analytics/football/data');
const source = JSON.parse(readFileSync(path.join(root, 'analytics/football/data/source.json'), 'utf8'));

const LEAGUE = new Map(LEAGUES.map(([id, name, country, tier]) => [id, { id, name, country, tier }]));

const lines = (file) => readFileSync(path.join(RAW, file), 'utf8').split('\n').filter(Boolean);
const number = (text) => (text === '' || text === undefined ? null : Number(text));
const inside = (value, [low, high]) => (value !== null && value >= low && value <= high ? value : null);
const round = (value, digits = 0) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits);
const cleanName = (text) => text.trim().replaceAll('\u0092', "'");
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function correctDate(division, iso) {
  if (!EXTRA.has(division)) return iso;
  const [year, month, day] = iso.split('-');
  return Number(day) <= 12 ? `${year}-${day}-${month}` : iso;
}

export function seasonOf(division, iso) {
  const year = Number(iso.slice(0, 4));
  if (division === 'ARG') return ARGENTINA.findLast(([from]) => iso >= from)[1];
  if (CALENDAR[division]) {
    const late = CALENDAR[division].find(([season, next]) => iso.slice(0, 4) > season && iso < next && Number(season) === year - 1);
    return late ? late[0] : String(year);
  }
  const turnover = (year === 2020 && TURNOVER_2020[division]) || `${year}-07-01`;
  const start = iso >= turnover ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- read clubs
const clubs = new Map();
function clubOf(country, rawName, aliases) {
  const cleaned = cleanName(rawName);
  const name = aliases?.[country]?.[cleaned] ?? cleaned;
  const key = `${country}|${name}`;
  let club = clubs.get(key);
  if (!club) {
    club = { key, country, raw: name, name: DISPLAY[country]?.[name] ?? name, other: new Set(), elo: new Map(), rows: [], seasons: [] };
    clubs.set(key, club);
  }
  if (cleaned !== name) club.other.add(cleaned);
  if (club.name !== name) club.other.add(name);
  return club;
}

// -------------------------------------------------------------- read matches
const repairs = { swappedDates: 0, noResult: 0, limited: 0, awarded: 0 };
const [matchHeader, ...matchLines] = lines('Matches.csv');
const FIELD = Object.fromEntries(matchHeader.trim().split(',').map((name, index) => [name, index]));
const matches = matchLines.map((line, order) => {
  const cell = line.split(',');
  const get = (name) => number(cell[FIELD[name]]);
  const limited = (value, ok) => { if (value !== null && !ok) { repairs.limited += 1; return null; } return value; };
  const division = cell[FIELD.Division];
  const country = LEAGUE.get(division).country;
  const rawDate = cell[FIELD.MatchDate];
  const date = correctDate(division, rawDate);
  if (date !== rawDate) repairs.swappedDates += 1;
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
  const line_ = get('HandiSize');
  const time = cell[FIELD.MatchTime];
  const style = ['C_LTH', 'C_LTA', 'C_VHD', 'C_VAD', 'C_HTB', 'C_PHB'].map((name) => { const value = get(name); return value === null ? null : Math.round(value * 100); });
  return {
    order, division, date, season: seasonOf(division, date),
    home: clubOf(country, cell[FIELD.HomeTeam], ALIASES), away: clubOf(country, cell[FIELD.AwayTeam], ALIASES), fh, fa,
    time: time ? Number(time.slice(0, 2) + time.slice(3, 5)) : null,
    values: [
      get('HTHome'), get('HTAway'), null, null,
      ...trio('OddHome', 'OddDraw', 'OddAway'), ...trio('MaxHome', 'MaxDraw', 'MaxAway'), side('Over25'), side('Under25'), side('MaxOver25'), side('MaxUnder25'),
      limited(line_, line_ !== null && Math.abs(line_) <= LIMITS.handicap), side('HandiHome'), side('HandiAway'),
      get('HomeShots'), get('AwayShots'), get('HomeTarget'), get('AwayTarget'), upTo('HomeFouls', LIMITS.fouls), upTo('AwayFouls', LIMITS.fouls),
      get('HomeCorners'), get('AwayCorners'), get('HomeYellow'), get('AwayYellow'), upTo('HomeRed', LIMITS.red), upTo('AwayRed', LIMITS.red), ...style,
    ],
  };
});
matches.sort((a, b) => byText(a.date, b.date) || (a.time ?? 0) - (b.time ?? 0) || a.order - b.order);
const through = matches.at(-1).date;

// ------------------------------------------------------------------ read Elo
const lastOriginal = isoToSnap(ELO_LAST_ORIGINAL);
const seedLimit = isoToSnap(ELO_SEED_LIMIT);
let eloRows = 0;
for (const line of lines('EloRatings.csv').slice(1)) {
  const [date, name, country, elo] = line.slice(1, -1).split('","');
  clubOf(country, name, ELO_ALIASES).elo.set(isoToSnap(date), Number(elo));
  eloRows += 1;
}
const lastSnap = isoToSnap(through);

// Continued ratings only mean something for a club that keeps playing league
// matches here and started from a recent original rating.
const lastPlayed = new Map();
for (const match of matches) for (const club of [match.home, match.away]) lastPlayed.set(club, match);
let droppedClubs = 0;
for (const club of clubs.values()) {
  if (!club.elo.size) continue;
  const originals = [...club.elo.keys()].filter((snap) => snap <= lastOriginal);
  const last = lastPlayed.get(club);
  const lastMatchSnap = last ? isoToSnap(last.date) : -1;
  const ongoing = last && !EXTRA.has(last.division) && last.season === seasonOf(last.division, through);
  const usable = originals.length > 0 && Math.max(...originals) >= seedLimit && lastMatchSnap > lastOriginal;
  const end = !usable ? lastOriginal : ongoing ? lastSnap : lastMatchSnap + 1;
  if (!usable && [...club.elo.keys()].some((snap) => snap > lastOriginal)) droppedClubs += 1;
  for (const snap of [...club.elo.keys()]) if (snap > end) club.elo.delete(snap);
}
for (const [key, club] of clubs) if (!club.elo.size && !lastPlayed.has(club)) clubs.delete(key);

// A rating counts for a match when its snapshot is at most one step old.
const ratingAt = (club, iso) => { const snap = isoToSnap(iso); return club.elo.get(snap) ?? club.elo.get(snap - 1) ?? null; };

// --------------------------------------------------------------------- slugs
const taken = new Set();
for (const club of [...clubs.values()].sort((a, b) => byText(a.key, b.key))) {
  let slug = slugify(club.name);
  if (taken.has(slug)) slug = `${slug}-${club.country.toLowerCase()}`;
  if (taken.has(slug)) throw new Error(`Club slug is not unique: ${slug}`);
  taken.add(slug);
  club.slug = slug;
}

// ------------------------------------------------------------------- seasons
const files = new Map();
const emit = (name, value) => files.set(name, `${JSON.stringify(value)}\n`);
const trimmed = (row) => { let end = row.length; while (end > 0 && row[end - 1] === null) end -= 1; return row.slice(0, end); };
const pair = (club) => [club.slug, club.name];

const grouped = new Map();
for (const match of matches) {
  const key = `${match.division}/${match.season}`;
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push(match);
}

// Seasons that follow each other differ by exactly one; a season missing from the source leaves a hole.
const orderOf = (division, season) => (division === 'ARG' ? ARGENTINA.findIndex(([, name]) => name === season) : Number(season.slice(0, 4)));
const seasonName = (division, order) => (CALENDAR[division] ? String(order) : division === 'ARG' ? ARGENTINA[order][1] : `${order}-${String((order + 1) % 100).padStart(2, '0')}`);
const isPlain = (division, season) => { const rule = ROUND_ROBIN[division]; return rule === 1 || Boolean(rule?.until && season <= rule.until); };
const seasonsOf = new Map(LEAGUES.map(([id]) => [id, []]));
for (const [key, list] of grouped) {
  const [division, season] = key.split('/');
  const played = new Map();
  for (const { home, away } of list) for (const club of [home, away]) played.set(club, (played.get(club) ?? 0) + 1);
  const counts = [...played.values()].sort((a, b) => a - b);
  const median = counts[Math.floor(counts.length / 2)];
  const visitors = new Set([...played].filter(([, count]) => count < median * 0.25).map(([club]) => club));
  const regular = [...played.keys()].filter((club) => !visitors.has(club));
  const members = [...played.keys()].sort((a, b) => byText(fold(a.name), fold(b.name)));
  const index = new Map(members.map((club, position) => [club, position]));
  const rows = list.map((match) => {
    const values = [...match.values];
    values[2] = round(ratingAt(match.home, match.date));
    values[3] = round(ratingAt(match.away, match.date));
    return trimmed([isoToDay(match.date), match.time, index.get(match.home), index.get(match.away), match.fh, match.fa, ...values]);
  });
  const playoffs = list.flatMap((match, row) => (visitors.has(match.home) || visitors.has(match.away) ? [row] : []));
  // A win to nil with no half-time score or statistics, in a season where nearly every match has a half-time
  // score, was awarded or voided: Belgium books 5-0, Süper Lig 3-0, and Reus's 2019 withdrawal 1-0.
  const halves = rows.filter((row) => row[COL.hh] != null).length;
  const awarded = rows.flatMap((row, position) => (!EXTRA.has(division) && halves >= rows.length * 0.85 && row[COL.hh] == null && row[COL.sh] == null && row[COL.fh] !== row[COL.fa] && row[COL.fh] * row[COL.fa] === 0 ? [position] : []));
  for (const position of awarded) { list[position].awarded = true; repairs.awarded += 1; }
  seasonsOf.get(division).push({ division, season, list, rows, members, index, playoffs, awarded, order: orderOf(division, season), teams: regular.length, n: list.length - playoffs.length });
}

for (const [division, seasons] of seasonsOf) {
  const latest = seasons.at(-1);
  const sizes = new Map();
  for (const item of seasons) if (item !== latest) { if (!sizes.has(item.teams)) sizes.set(item.teams, []); sizes.get(item.teams).push(item.n); }
  for (const item of seasons) {
    const peers = (sizes.get(item.teams) ?? []).toSorted((a, b) => a - b);
    item.expected = isPlain(division, item.season) ? item.teams * (item.teams - 1) : !EXTRA.has(division) && peers.length >= 3 ? peers[Math.floor(peers.length / 2)] : null;
    item.status = item === latest ? (EXTRA.has(division) ? 'cut' : 'open') : item.expected && item.n < item.expected * 0.995 ? 'partial' : 'full';
    item.table = standings(item.members.length, item.rows, { skip: item.playoffs });
  }
}

// ---------------------------------------------------------- season summaries
const trendRow = (item) => {
  const sum = { goalsH: 0, goalsA: 0, H: 0, D: 0, A: 0, btts: 0, over: 0, n: 0, oddsN: 0, fav: 0, margin: 0 };
  const stats = Object.fromEntries(['sh', 'th', 'foh', 'ch', 'yh', 'rh'].map((name) => [name, [0, 0]]));
  for (const [position, row] of item.rows.entries()) {
    const [fh, fa] = [row[COL.fh], row[COL.fa]];
    if (fh == null || fa == null || item.awarded.includes(position)) continue;
    const result = outcome(fh, fa);
    sum.n += 1; sum.goalsH += fh; sum.goalsA += fa; sum[result] += 1;
    if (fh && fa) sum.btts += 1;
    if (fh + fa > 2) sum.over += 1;
    for (const [name, total] of Object.entries(stats)) {
      const [home, away] = [row[COL[name]], row[COL[name] + 1]];
      if (home != null && away != null) { total[0] += 1; total[1] += home + away; }
    }
    const chance = implied(row[COL.o1] ?? null, row[COL.ox] ?? null, row[COL.o2] ?? null);
    if (chance) {
      const pick = favourite(row[COL.o1], row[COL.o2]);
      sum.margin += chance.margin;
      sum.oddsN += 1;
      if (pick && pick === result) sum.fav += 1;
    }
  }
  return [item.division, item.season, sum.n, sum.goalsH, sum.goalsA, sum.H, sum.D, sum.A, sum.btts, sum.over,
    ...['sh', 'th', 'foh', 'ch', 'yh', 'rh'].flatMap((name) => stats[name]), sum.oddsN, sum.fav, sum.oddsN ? round(sum.margin / sum.oddsN, 4) : null];
};

const trends = [];
const calibration = new Map();
for (const seasons of seasonsOf.values()) for (const item of seasons) {
  trends.push(trendRow(item));
  for (const row of item.rows) {
    const result = outcome(row[COL.fh], row[COL.fa]);
    const chance = result && implied(row[COL.o1] ?? null, row[COL.ox] ?? null, row[COL.o2] ?? null);
    if (!chance) continue;
    for (const [side, probability] of [['H', chance.home], ['D', chance.draw], ['A', chance.away]]) for (const scope of ['ALL', item.division]) {
      if (!calibration.has(scope)) calibration.set(scope, Array.from({ length: 20 }, () => [0, 0, 0]));
      const bin = calibration.get(scope)[Math.min(19, Math.floor(probability * 20))];
      bin[0] += 1; bin[1] += probability; if (side === result) bin[2] += 1;
    }
  }
}
emit('trends.json', { rows: trends });
emit('odds.json', { binSize: 0.05, leagues: Object.fromEntries([...calibration].map(([scope, bins]) => [scope, bins.map(([n, p, hits]) => [n, n ? round(p / n, 4) : null, hits])])) });

// ------------------------------------------------------- season & club files
for (const seasons of seasonsOf.values()) for (const item of seasons) {
  emit(`m/${item.division}/${item.season}.json`, {
    league: item.division, season: item.season, status: item.status, expected: item.expected, clubs: item.members.map(pair), playoffs: item.playoffs, awarded: item.awarded, rows: item.rows,
  });
  item.table.forEach((line, position) => {
    item.members[line.club].seasons.push([item.division, item.season, line.p, line.w, line.d, line.l, line.gf, line.ga, line.pts, position + 1, item.table.length, item.status]);
  });
}
const seasonIndex = new Map();
for (const club of clubs.values()) seasonIndex.set(club, new Map());
for (const match of matches) for (const [club, rival, atHome] of [[match.home, match.away, 1], [match.away, match.home, 0]]) {
  const key = `${match.division}/${match.season}`;
  const known = seasonIndex.get(club);
  if (!known.has(key)) known.set(key, known.size);
  club.rivals ??= new Map();
  if (!club.rivals.has(rival)) club.rivals.set(rival, club.rivals.size);
  club.rows.push([known.get(key), isoToDay(match.date), club.rivals.get(rival), atHome, atHome ? match.fh : match.fa, atHome ? match.fa : match.fh, round(ratingAt(club, match.date)), round(ratingAt(rival, match.date)), match.awarded ? 1 : null]);
}
const segments = (club) => {
  const out = [];
  for (const snap of [...club.elo.keys()].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && last[0] + last[1].length === snap) last[1].push(round(club.elo.get(snap)));
    else out.push([snap, [round(club.elo.get(snap))]]);
  }
  return out;
};
const allClubs = [...clubs.values()].sort((a, b) => byText(a.slug, b.slug));
for (const club of allClubs) {
  const table = new Map(club.seasons.map((line) => [`${line[0]}/${line[1]}`, line]));
  const status = new Map([...seasonIndex.get(club).keys()].map((key) => [key, grouped.get(key)]));
  club.seasonKeys = [...status.keys()];
  club.elos = segments(club);
  emit(`c/${club.slug}.json`, {
    slug: club.slug, name: club.name, country: club.country, elo: club.elos,
    rivals: [...(club.rivals?.keys() ?? [])].map(pair),
    seasons: club.seasonKeys.map((key) => table.get(key) ?? [...key.split('/'), 0, 0, 0, 0, 0, 0, 0, null, null, 'playoff']),
    rows: club.rows.map(trimmed),
  });
}

// ----------------------------------------------------------------- Elo files
const eloClubs = allClubs.filter((club) => club.elo.size);
for (let year = 2000; year <= Number(through.slice(0, 4)); year += 1) {
  const snaps = Array.from({ length: 24 }, (_, step) => (year - 2000) * 24 - 12 + step).filter((snap) => snap >= 0 && snap <= lastSnap);
  const members = eloClubs.filter((club) => snaps.some((snap) => club.elo.has(snap)));
  emit(`elo/${year}.json`, { year, snaps, clubs: members.map((club) => [club.slug, club.name, club.country]), rows: members.map((club) => snaps.map((snap) => round(club.elo.get(snap) ?? null, 1))) });
}
const rankAt = (snap) => eloClubs.filter((club) => club.elo.has(snap)).sort((a, b) => b.elo.get(snap) - a.elo.get(snap) || byText(a.slug, b.slug));
const yearly = [];
const nations = {};
const leaders = new Map();
for (let snap = 0; snap <= lastSnap; snap += 1) {
  const ranked = rankAt(snap);
  leaders.set(ranked[0], (leaders.get(ranked[0]) ?? 0) + 1);
  if (snap % 24 !== 0 && snap !== lastSnap) continue;
  yearly.push([snap, ranked.slice(0, 10).map((club) => [club.slug, club.name, club.country, round(club.elo.get(snap))])]);
  const perCountry = Map.groupBy(ranked, (club) => club.country);
  for (const [country, list] of [...perCountry].sort((a, b) => byText(a[0], b[0]))) {
    if (list.length < 5) continue;
    (nations[country] ??= []).push([snap, round(list.slice(0, 5).reduce((sum, club) => sum + club.elo.get(snap), 0) / 5)]);
  }
}
const peaks = eloClubs.map((club) => { let best = null; for (const [snap, value] of club.elo) if (!best || value > best[1]) best = [snap, value]; return [club.slug, club.name, club.country, round(best[1]), best[0]]; })
  .sort((a, b) => b[3] - a[3] || byText(a[0], b[0])).slice(0, 50);
emit('elo/history.json', { lastOriginal, lastSnap, yearly, nations, peaks, leaders: [...leaders].sort((a, b) => b[1] - a[1] || byText(a[0].slug, b[0].slug)).map(([club, count]) => [club.slug, club.name, club.country, count]) });

// ------------------------------------------------------------------- records
const card = (item, row, extra) => { const cells = item.rows[row]; return [item.division, item.season, cells[COL.day], ...pair(item.members[cells[COL.home]]), ...pair(item.members[cells[COL.away]]), cells[COL.fh], cells[COL.fa], extra]; };
const TOP = 10;
function recordsFor(seasons) {
  const games = seasons.flatMap((item) => item.rows.flatMap((cells, row) => (cells[COL.fh] == null || item.awarded.includes(row) ? [] : [{ item, row, cells }])));
  const top = (score, extra) => games.map((game) => [score(game.cells), game]).filter(([value]) => value !== null)
    .sort((a, b) => b[0] - a[0] || b[1].cells[COL.day] - a[1].cells[COL.day] || a[1].row - b[1].row).slice(0, TOP).map(([value, { item, row, cells }]) => card(item, row, extra ? extra(cells, value) : value));
  const out = {
    margin: top((c) => (c[COL.fh] === c[COL.fa] ? null : Math.abs(c[COL.fh] - c[COL.fa]) + (c[COL.fh] + c[COL.fa]) / 100), () => null),
    goals: top((c) => c[COL.fh] + c[COL.fa]),
    comeback: top((c) => {
      if (c[COL.hh] == null) return null;
      const swing = c[COL.fh] > c[COL.fa] ? c[COL.ha] - c[COL.hh] : c[COL.fa] > c[COL.fh] ? c[COL.hh] - c[COL.ha] : null;
      return swing > 0 ? swing : null;
    }, (c) => `${c[COL.hh]}–${c[COL.ha]}`),
    oddsUpset: top((c) => (c[COL.o1] == null || c[COL.fh] === c[COL.fa] ? null : c[COL.fh] > c[COL.fa] ? c[COL.o1] : c[COL.o2])),
    eloUpset: top((c) => (c[COL.eh] == null || c[COL.ea] == null || c[COL.fh] === c[COL.fa] ? null : c[COL.fh] > c[COL.fa] ? c[COL.ea] - c[COL.eh] : c[COL.eh] - c[COL.ea])),
    cards: top((c) => (c[COL.yh] == null || c[COL.ya] == null || c[COL.rh] == null || c[COL.ra] == null ? null : c[COL.yh] + c[COL.ya] + c[COL.rh] + c[COL.ra])),
  };
  const campaigns = seasons.filter((item) => item.status === 'full').flatMap((item) => item.table.filter((line) => line.p >= 20).map((line) => ({ item, line, club: item.members[line.club] })));
  const best = (score, digits = 2) => campaigns.map((entry) => [score(entry.line), entry]).sort((a, b) => b[0] - a[0] || byText(b[1].item.season, a[1].item.season) || byText(a[1].club.slug, b[1].club.slug))
    .slice(0, TOP).map(([value, { item, line, club }]) => [item.division, item.season, ...pair(club), line.p, line.w, line.d, line.l, line.gf, line.ga, line.pts, round(Math.abs(value), digits)]);
  out.bestPoints = best((line) => line.pts / line.p);
  out.worstPoints = best((line) => -line.pts / line.p);
  out.bestAttack = best((line) => line.gf / line.p);
  out.bestDefence = best((line) => -line.ga / line.p);
  // Runs count league matches inside one division; a club leaving it, or a season with missing matches, ends the run.
  const runs = { wins: [], unbeaten: [], winless: [], losses: [] };
  for (const list of Map.groupBy(seasons, (item) => item.division).values()) {
    const streams = new Map();
    list.forEach((item) => {
      for (const [row, cells] of item.rows.entries()) {
        if (item.playoffs.includes(row) || item.awarded.includes(row)) continue;
        for (const [side, other, scored, conceded] of [[COL.home, COL.away, COL.fh, COL.fa], [COL.away, COL.home, COL.fa, COL.fh]]) {
          const club = item.members[cells[side]];
          if (!streams.has(club)) streams.set(club, []);
          streams.get(club).push([item.order, cells[COL.day], cells[other], 0, cells[scored] ?? null, cells[conceded] ?? null]);
        }
      }
    });
    const broken = new Set(list.flatMap((item) => (item.status === 'partial' ? [item.order] : [])));
    for (const [club, stream] of streams) {
      // Split where the club was away from the division for a season.
      const parts = [];
      for (const row of stream) { const last = parts.at(-1); if (last && row[0] - last.at(-1)[0] <= 1) last.push(row); else parts.push([row]); }
      for (const part of parts) for (const [name, run] of Object.entries(longestRuns(part, broken))) if (run.length) runs[name].push([list[0].division, ...pair(club), run.length, run.from, run.to]);
    }
  }
  for (const [name, list] of Object.entries(runs)) out[name] = list.sort((a, b) => b[3] - a[3] || b[4] - a[4] || byText(a[1], b[1])).slice(0, TOP);
  return out;
}
emit('r/ALL.json', recordsFor([...seasonsOf.values()].flat()));
for (const [division, seasons] of seasonsOf) emit(`r/${division}.json`, recordsFor(seasons));

// --------------------------------------------------------------------- index
const statNames = ['ht', 'elo', 'odds', 'over', 'line', 'shots', 'fouls', 'corners', 'cards'];
const statColumns = [COL.hh, COL.eh, COL.o1, COL.over, COL.line, COL.sh, COL.foh, COL.ch, COL.yh];
const coverage = (seasons) => Object.fromEntries(statNames.map((name, position) => {
  let count = 0; let from = null; let to = null;
  for (const item of seasons) for (const cells of item.rows) if (cells[statColumns[position]] != null) { count += 1; from ??= item.season; to = item.season; }
  return [name, [count, from, to]];
}));
emit('index.json', {
  source: { commit: source.commit, date: source.commitDate, retrieved: source.retrieved }, through, lastOriginal, lastSnap,
  counts: { matches: matches.length, elo: eloRows, clubs: clubs.size, leagues: LEAGUES.length }, repairs: { ...repairs, droppedClubs },
  countries: COUNTRIES,
  leagues: LEAGUES.map(([id, name, country, tier]) => {
    const seasons = seasonsOf.get(id);
    return {
      id, name, country, tier, extra: EXTRA.has(id), note: FORMAT_NOTES[id] ?? null, matches: seasons.reduce((sum, item) => sum + item.rows.length, 0), from: seasons[0].list[0].date, to: seasons.at(-1).list.at(-1).date, coverage: coverage(seasons),
      missing: Array.from({ length: seasons.at(-1).order - seasons[0].order + 1 }, (_, step) => seasons[0].order + step).filter((order) => !seasons.some((item) => item.order === order)).map((order) => seasonName(id, order)),
      seasons: seasons.map((item) => { const leader = item.members[item.table[0].club]; return [item.season, item.n, item.expected, item.teams, item.status, leader.slug, leader.name]; }),
    };
  }),
});
// slug, name, country, latest rating or null, last division, last season, other spellings
emit('clubs.json', allClubs.map((club) => {
  const last = club.seasonKeys.at(-1)?.split('/') ?? [null, null];
  const points = eloPoints(club.elos);
  const [snap, value] = points.at(-1) ?? [null, null];
  return [club.slug, club.name, club.country, snap === lastSnap ? value : null, last[0], last[1], [...club.other].filter((name) => fold(name) !== fold(club.name)).sort(byText).join('|') || null];
}));

// ------------------------------------------------------------- write / check
function listFiles(dir, prefix = '') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => { const full = path.join(dir, name); return statSync(full).isDirectory() ? listFiles(full, `${prefix}${name}/`) : [`${prefix}${name}`]; });
}

export function checkFootballData() {
  const problems = [];
  const present = new Set(listFiles(OUT));
  for (const [name, text] of files) {
    if (!present.delete(name)) problems.push(`missing ${name}`);
    else if (readFileSync(path.join(OUT, name), 'utf8') !== text) problems.push(`stale ${name}`);
  }
  for (const name of present) problems.push(`unexpected ${name}`);
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const problems = checkFootballData();
    if (problems.length) { console.error(`Football data is stale (${problems.length}): ${problems.slice(0, 5).join(', ')}. Run: node scripts/football/build-football.mjs`); process.exitCode = 1; } else console.log(`Football data is current (${files.size} files).`);
  } else {
    rmSync(OUT, { recursive: true, force: true });
    for (const [name, text] of files) { const full = path.join(OUT, name); mkdirSync(path.dirname(full), { recursive: true }); writeFileSync(full, text); }
    const bytes = [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0);
    console.log(`Football data: ${files.size} files, ${(bytes / 1e6).toFixed(1)} MB, ${clubs.size} clubs, through ${snapToIso(lastSnap)} / ${through}.`, repairs, { droppedClubs });
  }
}
