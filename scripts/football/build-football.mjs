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
import { COUNTRIES, CURTAILED, EXTRA, FORMAT_NOTES, LEAGUES, ROUND_ROBIN, SEASON_NOTES } from './config.mjs';
import { AVERAGE, CHANCES, countryScale, rateLeagues } from './elo.mjs';
import { DATA, LEAGUE, byText, parseCsv, readMatches, readSeasons, root, seasonName } from './matches.mjs';

const OUT = path.join(root, 'frontend/analytics/football/data');
const source = JSON.parse(readFileSync(path.join(DATA, 'source.json'), 'utf8'));
// Ratings land exactly on a half now and then, and the last bits of Math.log and Math.exp differ between JavaScript
// engines. Dropping what is smaller than a billionth first gives the same file everywhere.
const settle = (value) => Math.round(value * 1e9) / 1e9;
const round = (value, digits = 0) => (value === null ? null : Math.round(settle(value * 10 ** digits)) / 10 ** digits);

const { matches, clubs, repairs, overlay } = readMatches();
const grouped = readSeasons(matches);
const through = matches.at(-1).date;
const lastSnap = isoToSnap(through);
for (const match of matches) if (match.awarded) repairs.awarded += 1;

// ---------------------------------------------------------------- our ratings
// Snapshots are taken on the 1st and 15th of each month, before that day's matches. A club has one while its
// division is being played: until 200 days after its latest match, until a new season starts without it, or
// until the data for its division ends.
const lastOfDivision = new Map();
for (const match of matches) lastOfDivision.set(match.division, match);
// A division is current while its latest match is not much older than the newest match of all: at most four
// months, or the whole winter for a league that plays from spring to autumn.
const isCurrent = (division) => { const { day, season } = lastOfDivision.get(division); return matches.at(-1).day - day <= (season.includes('-') ? 120 : 200); };
const opened = new Map();
const lastPlayed = new Map();
for (const club of clubs.values()) club.elo = new Map();
const divisions = new Map();
const isRated = (club, day) => {
  const last = lastPlayed.get(club);
  const latest = opened.get(last.division);
  if (day - last.day > 200 || (!isCurrent(last.division) && day - lastOfDivision.get(last.division).day > 15)) return false;
  if (latest === last.season) return true;
  // Early in a season some clubs have not played yet, so wait until nearly all of them are known.
  const [now, before] = [latest, last.season].map((season) => grouped.get(`${last.division}/${season}`));
  return now.played.has(club) || now.played.size < (before.played.size - before.visitors.size) * 0.9;
};
let nextSnap = 0;
const takeSnaps = (day, ratings) => {
  for (; nextSnap <= lastSnap && isoToDay(snapToIso(nextSnap)) <= day; nextSnap += 1) {
    const at = isoToDay(snapToIso(nextSnap));
    for (const [club, rating] of ratings) if (lastPlayed.has(club) && isRated(club, at)) {
      club.elo.set(nextSnap, rating);
      if (!divisions.has(club)) divisions.set(club, new Map());
      divisions.get(club).set(nextSnap, lastPlayed.get(club).division);
    }
  }
};
const cupFile = parseCsv(readFileSync(path.join(DATA, 'raw/europe.csv'), 'utf8'));
const cups = cupFile.rows.map((cells) => {
  const row = Object.fromEntries(cupFile.header.map((name, index) => [name, cells[index]]));
  const pair = [`${row.HomeCountry}|${row.HomeTeam}`, `${row.AwayCountry}|${row.AwayTeam}`].map((key) => clubs.get(key));
  if (pair.includes(undefined)) throw new Error(`europe.csv: unknown club in ${cells.join(',')}`);
  const goals = Number(row.Home90) - Number(row.Away90);
  return { day: isoToDay(row.Date), home: row.HomeCountry, away: row.AwayCountry, neutral: row.Neutral === '1', pair, gap: null, won: goals > 0 ? 1 : goals < 0 ? 0 : 0.5 };
});
let nextCup = 0;
const rateCups = (day, ratings) => {
  for (; nextCup < cups.length && cups[nextCup].day < day; nextCup += 1) {
    const [home, away] = cups[nextCup].pair.map((club) => ratings.get(club));
    if (home !== undefined && away !== undefined) cups[nextCup].gap = home - away;
  }
};
const { ratings, homeAdvantage } = rateLeagues(matches, grouped, (division) => LEAGUE.get(division).tier, undefined, {
  onDay: (day, live) => { takeSnaps(day, live); rateCups(day, live); },
  onMatch: (match, home, away) => {
    match.values[2] = round(home);
    match.values[3] = round(away);
    const key = `${match.division}/${match.season}`;
    opened.set(match.division, match.season);
    if (!grouped.get(key).visitors.has(match.home)) lastPlayed.set(match.home, match);
    if (!grouped.get(key).visitors.has(match.away)) lastPlayed.set(match.away, match);
  },
});
takeSnaps(Infinity, ratings);
rateCups(Infinity, ratings);
const linked = cups.filter((cup) => cup.gap !== null);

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

const isPlain = (division, season) => { const rule = ROUND_ROBIN[division]; return rule === 1 || Boolean(rule?.until && season <= rule.until); };
const seasonsOf = new Map(LEAGUES.map(([id]) => [id, []]));
for (const { division, season, order, list, played, visitors } of grouped.values()) {
  const regular = [...played.keys()].filter((club) => !visitors.has(club));
  const members = [...played.keys()].sort((a, b) => byText(fold(a.name), fold(b.name)));
  const index = new Map(members.map((club, position) => [club, position]));
  const rows = list.map((match) => {
    return trimmed([match.day, match.time, index.get(match.home), index.get(match.away), match.fh, match.fa, ...match.values]);
  });
  const playoffs = list.flatMap((match, row) => (visitors.has(match.home) || visitors.has(match.away) ? [row] : []));
  const awarded = list.flatMap((match, row) => (match.awarded ? [row] : []));
  seasonsOf.get(division).push({ division, season, list, rows, members, index, playoffs, awarded, order, teams: regular.length, n: list.length - playoffs.length });
}

const middle = (sorted) => sorted[Math.floor(sorted.length / 2)];
for (const [division, seasons] of seasonsOf) {
  const latest = seasons.at(-1);
  const sizes = new Map();
  for (const item of seasons) if (item !== latest) { if (!sizes.has(item.teams)) sizes.set(item.teams, []); sizes.get(item.teams).push(item.n); }
  for (const item of seasons) {
    const peers = (sizes.get(item.teams) ?? []).toSorted((a, b) => a - b);
    const short = CURTAILED[division]?.includes(item.season);
    const usual = peers.length >= 3 ? middle(peers) : null;
    item.expected = short ? null : isPlain(division, item.season) ? item.teams * (item.teams - 1) : EXTRA.has(division) ? null : usual;
    // The extra leagues change their format often, so only a season far below the usual size counts as incomplete.
    if (EXTRA.has(division) && item !== latest && usual && item.n < usual * 0.4) item.expected = usual;
    const whole = !item.expected || item.n >= item.expected * 0.995;
    // Without a fixed schedule the latest season is over once it is as long as the one before it.
    const before = seasons.at(-2);
    const over = item.expected ? whole : before?.teams === item.teams && item.n >= before.n * 0.995;
    if (item === latest && !over) item.status = isCurrent(division) ? 'open' : 'cut';
    else item.status = !whole ? 'partial' : short ? 'short' : 'full';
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
    league: item.division, season: item.season, status: item.status, expected: item.expected, note: SEASON_NOTES[`${item.division}/${item.season}`], clubs: item.members.map(pair), playoffs: item.playoffs, awarded: item.awarded, rows: item.rows,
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
  club.rows.push([known.get(key), match.day, club.rivals.get(rival), atHome, atHome ? match.fh : match.fa, atHome ? match.fa : match.fh, match.values[atHome ? 2 : 3], match.values[atHome ? 3 : 2], match.awarded ? 1 : null]);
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
  const status = new Map([...seasonIndex.get(club).keys()].map((key) => [key, true]));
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
// The format is documented in analytics/football/ELO.md; other pages read these files too.
const eloClubs = allClubs.filter((club) => club.elo.size);
const spans = (club, snaps) => { const out = []; snaps.forEach((snap, position) => { const division = divisions.get(club)?.get(snap); if (division && out.at(-1)?.[1] !== division) out.push([position, division]); }); return out; };
for (let year = 2000; year <= Number(through.slice(0, 4)); year += 1) {
  const snaps = Array.from({ length: 24 }, (_, step) => (year - 2000) * 24 - 12 + step).filter((snap) => snap >= 0 && snap <= lastSnap);
  const members = eloClubs.filter((club) => snaps.some((snap) => club.elo.has(snap)));
  emit(`elo/${year}.json`, { year, snaps, clubs: members.map((club) => [club.slug, club.name, club.country, spans(club, snaps)]), rows: members.map((club) => snaps.map((snap) => round(club.elo.get(snap) ?? null, 1))) });
}

// Country levels exist from the first snapshot on which five countries can be placed.
const levels = [];
for (let snap = 0; snap <= lastSnap; snap += 1) {
  const day = isoToDay(snapToIso(snap));
  levels.push(linked.length && linked[0].day < day ? countryScale(linked, day) : new Map());
}
const scaleFrom = levels.findIndex((level) => [...level.values()].filter((item) => item.placed).length >= 5);
const scaled = [...new Set(levels.flatMap((level) => [...level].filter(([, item]) => item.placed).map(([country]) => country)))].sort(byText);
emit('elo/scale.json', {
  from: scaleFrom,
  // One entry per snapshot from `from`: [level, standard error, cup matches in five years, placed 1|0], or null.
  countries: Object.fromEntries(scaled.map((country) => [country, levels.slice(scaleFrom).map((level) => { const item = level.get(country); return item ? [round(item.level), round(item.error), item.n, item.placed ? 1 : 0] : null; })])),
});

const isTop = (club, snap) => LEAGUE.get(divisions.get(club).get(snap)).tier === 1;
const place = (club, snap) => { const item = levels[snap].get(club.country); return item?.placed && isTop(club, snap) ? club.elo.get(snap) + item.level : null; };
const line = (club, value) => [club.slug, club.name, club.country, round(value)];
/** Leaders, peaks and yearly top places for one way of reading the ratings. */
function chronicle(members, valueAt, first, depth) {
  const leaders = new Map();
  const peaks = new Map();
  const yearly = [];
  for (let snap = first; snap <= lastSnap; snap += 1) {
    const ranked = members.flatMap((club) => { const value = club.elo.has(snap) ? valueAt(club, snap) : null; return value === null ? [] : [[club, value]]; }).sort((a, b) => b[1] - a[1] || byText(a[0].slug, b[0].slug));
    if (!ranked.length) continue;
    leaders.set(ranked[0][0], (leaders.get(ranked[0][0]) ?? 0) + 1);
    for (const [club, value] of ranked) if (!peaks.has(club) || value > peaks.get(club)[0]) peaks.set(club, [value, snap]);
    if (snap % 24 === 0 || snap === lastSnap) yearly.push([snap, ranked.slice(0, depth).map(([club, value]) => line(club, value))]);
  }
  return {
    leaders: [...leaders].sort((a, b) => b[1] - a[1] || byText(a[0].slug, b[0].slug)).map(([club, count]) => [club.slug, club.name, club.country, count]),
    peaks: [...peaks].sort((a, b) => b[1][0] - a[1][0] || byText(a[0].slug, b[0].slug)).slice(0, 25).map(([club, [value, snap]]) => [...line(club, value), snap]), yearly,
  };
}
// Every club starts level, so the first year of a country says nothing about who was best.
const firstOf = (members) => Math.min(...members.map((club) => club.elo.keys().next().value));
const byCountry = Map.groupBy(eloClubs, (club) => club.country);
emit('elo/history.json', {
  scaleFrom, lastSnap, europe: chronicle(eloClubs, place, scaleFrom, 5),
  countries: Object.fromEntries([...byCountry].sort((a, b) => byText(a[0], b[0])).map(([country, members]) => [country, chronicle(members, (club, snap) => (isTop(club, snap) ? club.elo.get(snap) : null), firstOf(members) + 24, 5)])),
});
// Ratings after every match in the data, for forecasts of what comes next.
const endDay = matches.at(-1).day;
const endLevels = countryScale(linked, endDay + 1);
emit('elo/current.json', {
  through, average: AVERAGE, chances: CHANCES, homeAdvantage: Object.fromEntries([...homeAdvantage].sort((a, b) => byText(a[0], b[0])).map(([country, value]) => [country, round(value, 1)])),
  levels: Object.fromEntries([...endLevels].map(([country, item]) => [country, [round(item.level, 1), round(item.error, 1), item.placed ? 1 : 0]])),
  clubs: allClubs.filter((club) => lastPlayed.has(club) && isRated(club, endDay)).map((club) => [club.slug, club.country, lastPlayed.get(club).division, lastPlayed.get(club).season, round(ratings.get(club), 1)]),
});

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
  const campaigns = seasons.filter((item) => item.status === 'full' || item.status === 'short').flatMap((item) => item.table.filter((line) => line.p >= 20).map((line) => ({ item, line, club: item.members[line.club] })));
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
const statNames = ['ht', 'odds', 'over', 'line', 'shots', 'fouls', 'corners', 'cards'];
const statColumns = [COL.hh, COL.o1, COL.over, COL.line, COL.sh, COL.foh, COL.ch, COL.yh];
const coverage = (seasons) => Object.fromEntries(statNames.map((name, position) => {
  let count = 0; let from = null; let to = null;
  for (const item of seasons) for (const cells of item.rows) if (cells[statColumns[position]] != null) { count += 1; from ??= item.season; to = item.season; }
  return [name, [count, from, to]];
}));
emit('index.json', {
  source: { commit: source.commit, date: source.commitDate, retrieved: source.retrieved }, through, lastSnap, scaleFrom, updated: overlay.added + overlay.replaced > 0,
  counts: { matches: matches.length, cups: linked.length, clubs: clubs.size, leagues: LEAGUES.length }, repairs,
  countries: COUNTRIES,
  leagues: LEAGUES.map(([id, name, country, tier]) => {
    const seasons = seasonsOf.get(id);
    return {
      id, name, country, tier, extra: EXTRA.has(id), current: isCurrent(id), note: FORMAT_NOTES[id] ?? null, matches: seasons.reduce((sum, item) => sum + item.rows.length, 0), from: seasons[0].list[0].date, to: seasons.at(-1).list.at(-1).date, coverage: coverage(seasons),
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
    console.log(`Football data: ${files.size} files, ${(bytes / 1e6).toFixed(1)} MB, ${clubs.size} clubs, through ${snapToIso(lastSnap)} / ${through}.`, repairs, overlay);
  }
}
