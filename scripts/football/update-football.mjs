// Fetches the season files from Football-Data.co.uk, checks them, stores them under
// analytics/football/data/updates/ and rebuilds the ratings and pages' data.
//
//   node scripts/football/update-football.mjs               this season, plus every league with one file for all seasons
//   node scripts/football/update-football.mjs --fill-gaps   also every season that is missing or incomplete here
//   node scripts/football/update-football.mjs --dry-run     fetch and check, write nothing
//   node scripts/football/update-football.mjs --only T1,E0  limit the divisions
//
// Exit code: 0 all good, 1 at least one file was refused or could not be fetched, 2 wrong use.
// One request at a time, a pause between requests, and nothing is asked for twice when the site says
// it has not changed. Read the site's terms in analytics/football/DATA_NOTES.md before scheduling it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRA, LEAGUES } from './config.mjs';
import { isoToDay } from '../../frontend/analytics/football/core.js';
import { DATA, LEAGUE, NEAR, byText, keptName, readMatches, readSeasons, readUpdates, seasonOf } from './matches.mjs';

const SITE = 'https://www.football-data.co.uk';
const PAUSE = 3000;
// Codes of the leagues that the site keeps in one file for all seasons.
const EXTRA_CODE = { DEN: 'DNK', JAP: 'JPN', ROM: 'ROU', SUI: 'SWZ' };
export const COLUMNS = [
  'Division', 'MatchDate', 'MatchTime', 'HomeTeam', 'AwayTeam', 'FTHome', 'FTAway', 'FTResult', 'HTHome', 'HTAway', 'HTResult', 'HomeShots', 'AwayShots', 'HomeTarget', 'AwayTarget', 'HomeFouls', 'AwayFouls', 'HomeCorners', 'AwayCorners',
  'HomeYellow', 'AwayYellow', 'HomeRed', 'AwayRed', 'OddHome', 'OddDraw', 'OddAway', 'MaxHome', 'MaxDraw', 'MaxAway', 'Over25', 'Under25', 'MaxOver25', 'MaxUnder25', 'HandiSize', 'HandiHome', 'HandiAway',
];
// Our column -> the site's names for it, oldest spelling last. A group in EXTRA_ODDS is used as a whole.
const FROM = {
  MatchTime: ['Time'], HomeTeam: ['HomeTeam', 'Home', 'HT'], AwayTeam: ['AwayTeam', 'Away', 'AT'], FTHome: ['FTHG', 'HG'], FTAway: ['FTAG', 'AG'], FTResult: ['FTR', 'Res'], HTHome: ['HTHG'], HTAway: ['HTAG'], HTResult: ['HTR'],
  HomeShots: ['HS'], AwayShots: ['AS'], HomeTarget: ['HST'], AwayTarget: ['AST'], HomeFouls: ['HF'], AwayFouls: ['AF'], HomeCorners: ['HC'], AwayCorners: ['AC'], HomeYellow: ['HY'], AwayYellow: ['AY'], HomeRed: ['HR'], AwayRed: ['AR'],
  Over25: ['B365>2.5'], Under25: ['B365<2.5'], MaxOver25: ['Max>2.5', 'BbMx>2.5'], MaxUnder25: ['Max<2.5', 'BbMx<2.5'], HandiSize: ['AHh', 'BbAHh', 'B365AH'], HandiHome: ['B365AHH'], HandiAway: ['B365AHA'],
};
const TRIOS = {
  OddHome: [['B365H', 'B365D', 'B365A'], ['B365CH', 'B365CD', 'B365CA'], ['PSCH', 'PSCD', 'PSCA'], ['PH', 'PD', 'PA'], ['AvgCH', 'AvgCD', 'AvgCA'], ['AvgH', 'AvgD', 'AvgA']],
  MaxHome: [['MaxH', 'MaxD', 'MaxA'], ['BbMxH', 'BbMxD', 'BbMxA'], ['MaxCH', 'MaxCD', 'MaxCA']],
};
const TRIO_COLUMNS = { OddHome: ['OddHome', 'OddDraw', 'OddAway'], MaxHome: ['MaxHome', 'MaxDraw', 'MaxAway'] };

/** Text of a downloaded file: UTF-8 when it is valid, otherwise Windows-1252. */
export function decode(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function cells(line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let text = '';
  let quoted = false;
  for (const char of line) { if (char === '"') quoted = !quoted; else if (char === ',' && !quoted) { out.push(text); text = ''; } else text += char; }
  return [...out, text];
}

export function isoOf(text) {
  const found = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text.trim());
  if (!found) return null;
  const [, day, month, year] = found;
  const full = year.length === 4 ? Number(year) : Number(year) + (Number(year) > 80 ? 1900 : 2000);
  const iso = `${full}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const back = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(back.getTime()) || back.toISOString().slice(0, 10) !== iso ? null : iso;
}

/**
 * Turn one downloaded file into our rows, grouped by season. Throws with a reason when the file is not
 * what it should be; a fixture without a score yet is left out.
 */
export function convert(text, division, { season = null, today }) {
  const [head, ...body] = text.split(/\r?\n/).filter((line) => /[^,\s]/.test(line)).map(cells);
  const header = head.map((name) => name.trim());
  const at = (names) => names.map((name) => header.indexOf(name)).find((index) => index >= 0) ?? -1;
  for (const need of ['HomeTeam', 'AwayTeam', 'FTHome', 'FTAway']) if (at(FROM[need]) < 0) throw new Error(`no column for ${need}; the file starts with "${header.slice(0, 6).join(',')}"`);
  if (header.indexOf('Date') < 0) throw new Error('no Date column');
  const seasons = new Map();
  body.forEach((row, index) => {
    const get = (names) => (row[at(names)] ?? '').trim();
    const where = `line ${index + 2}`;
    const [home, away] = [get(FROM.HomeTeam), get(FROM.AwayTeam)].map((name) => name.replaceAll('\u2019', "'").replaceAll('\u0092', "'"));
    if (!home && !away) return;
    if (!home || !away || home === away) throw new Error(`${where}: clubs "${home}" and "${away}"`);
    if (header.includes('Div') && row[header.indexOf('Div')].trim() !== division) throw new Error(`${where}: division "${row[header.indexOf('Div')]}" in the ${division} file`);
    const date = isoOf(row[header.indexOf('Date')] ?? '');
    if (!date) throw new Error(`${where}: date "${row[header.indexOf('Date')]}"`);
    const [fh, fa] = [get(FROM.FTHome), get(FROM.FTAway)];
    if (fh === '' && fa === '') return;
    if (!/^\d{1,2}$/.test(fh) || !/^\d{1,2}$/.test(fa) || Number(fh) > 20 || Number(fa) > 20) throw new Error(`${where}: score "${fh}-${fa}"`);
    if (date > today) throw new Error(`${where}: a result on ${date}, which is after today`);
    const own = seasonOf(division, date);
    if (season && own !== season) throw new Error(`${where}: ${date} is not in season ${season}`);
    const won = Number(fh) > Number(fa) ? 'H' : Number(fh) < Number(fa) ? 'A' : 'D';
    const said = get(FROM.FTResult);
    if (said && said !== won) throw new Error(`${where}: ${fh}-${fa} is marked "${said}"`);
    const out = { Division: division, MatchDate: date };
    for (const [name, names] of Object.entries(FROM)) out[name] = get(names);
    Object.assign(out, { HomeTeam: home, AwayTeam: away, FTResult: won });
    if (/^\d{1,2}:\d{2}$/.test(out.MatchTime)) out.MatchTime = `${out.MatchTime.padStart(5, '0')}:00`; else out.MatchTime = '';
    for (const [name, groups] of Object.entries(TRIOS)) {
      const group = groups.find((names) => names.every((item) => Number((row[header.indexOf(item)] ?? '').trim()) > 1));
      TRIO_COLUMNS[name].forEach((column, position) => { out[column] = group ? row[header.indexOf(group[position])].trim() : ''; });
    }
    for (const column of COLUMNS.slice(11)) if (out[column] !== '' && !Number.isFinite(Number(out[column]))) out[column] = '';
    if (!seasons.has(own)) seasons.set(own, []);
    seasons.get(own).push(out);
  });
  return seasons;
}

/** Reasons to refuse one season, given what we already hold for it. An empty list means it is fine. */
export function problems(rows, division, held, knownNames) {
  const { country } = LEAGUE.get(division);
  const found = [];
  const names = new Map();
  const perDay = new Map();
  for (const row of rows) {
    const pair = [row.HomeTeam, row.AwayTeam].map((name) => keptName(country, name));
    pair.forEach((name, side) => {
      names.set(name, row[side ? 'AwayTeam' : 'HomeTeam']);
      const key = `${row.MatchDate}|${name}`;
      if (perDay.has(key)) found.push(`${name} plays twice on ${row.MatchDate}`);
      perDay.set(key, row);
    });
  }
  if (names.size > 34) found.push(`${names.size} clubs in one season`);
  // A match we hold that is absent here, while one of its clubs plays that day under another opponent, is a
  // spelling we do not know: accepting it would create the same match twice.
  const mine = new Set(rows.map((row) => `${keptName(country, row.HomeTeam)}|${keptName(country, row.AwayTeam)}`));
  let lost = 0;
  for (const match of held) {
    if (mine.has(`${match.home.raw}|${match.away.raw}`)) continue;
    lost += 1;
    for (const [club, other, side] of [[match.home, match.away, 'AwayTeam'], [match.away, match.home, 'HomeTeam']]) {
      const row = perDay.get(`${match.date}|${club.raw}`);
      if (row && !names.has(other.raw)) found.push(`"${row[side]}" looks like our "${other.raw}" (${match.date}); add it to ALIASES.${country} in config.mjs`);
    }
  }
  if (lost > Math.max(2, held.length * 0.02)) found.push(`${lost} of the ${held.length} matches we hold are not in the file`);
  return { refuse: [...new Set(found)].slice(0, 6), fresh: [...names].filter(([name]) => !knownNames.has(`${country}|${name}`)).map(([, raw]) => raw) };
}

/** How many rows bring a match or a score that we do not hold yet. */
export function news(rows, division, held) {
  const { country } = LEAGUE.get(division);
  const mine = Map.groupBy(held, (match) => `${match.home.raw}|${match.away.raw}`);
  return rows.filter((row) => !(mine.get(`${keptName(country, row.HomeTeam)}|${keptName(country, row.AwayTeam)}`) ?? []).some((match) => Math.abs(match.day - isoToDay(row.MatchDate)) <= NEAR && match.fh === Number(row.FTHome) && match.fa === Number(row.FTAway))).length;
}

/** Which files to ask for. */
export function plan({ today, only = null, gaps = [] }) {
  const year = Number(today.slice(0, 4));
  const start = today.slice(5) >= '07-15' ? year : year - 1;
  const name = (first) => `${first}-${String((first + 1) % 100).padStart(2, '0')}`;
  const url = (division, season) => `${SITE}/mmz4281/${season.slice(2, 4)}${season.slice(5)}/${division}.csv`;
  const jobs = new Map();
  for (const [division] of LEAGUES) {
    if (only && !only.includes(division)) continue;
    if (EXTRA.has(division)) jobs.set(division, { division, season: null, url: `${SITE}/new/${EXTRA_CODE[division] ?? division}.csv` });
    // Late corrections to last season still arrive in summer.
    else for (const season of today.slice(5) < '09-01' && today.slice(5) >= '07-15' ? [name(start - 1), name(start)] : [name(start)]) jobs.set(`${division}/${season}`, { division, season, url: url(division, season) });
  }
  for (const { division, season } of gaps) if (!EXTRA.has(division) && (!only || only.includes(division))) jobs.set(`${division}/${season}`, { division, season, url: url(division, season) });
  return [...jobs.values()];
}

/** Seasons of the main leagues that are absent or incomplete in the published index. */
export function gapsIn(index) {
  return index.leagues.filter((league) => !league.extra).flatMap((league) => [...league.missing, ...league.seasons.filter((row) => row[4] === 'partial').map((row) => row[0])].map((season) => ({ division: league.id, season })));
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
async function fetchFile(url, known, { get, pause }) {
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await get(url, { headers: { 'user-agent': 'football-centre-updater', ...(known?.modified ? { 'if-modified-since': known.modified } : {}) }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
    } catch (error) {
      if (attempt === 3) return { failed: `no answer (${error.cause?.code ?? error.name})` };
      await wait(pause * 2 ** attempt);
      continue;
    }
    if (response.status === 304) return { same: true };
    // The site says no: stop asking altogether instead of trying again.
    if ([401, 403, 429].includes(response.status)) return { failed: `HTTP ${response.status}`, stop: true };
    if (response.status === 404) return { failed: 'HTTP 404' };
    if (response.ok) return { text: decode(new Uint8Array(await response.arrayBuffer())), modified: response.headers.get('last-modified') };
    if (attempt === 3) return { failed: `HTTP ${response.status}` };
    await wait(pause * 2 ** attempt);
  }
}

const csv = (rows) => `${[COLUMNS.join(','), ...rows.map((row) => COLUMNS.map((name) => row[name] ?? '').join(','))].join('\n')}\n`;

/** Fetch, check and store. Returns { stored, same, refused, failed, notes }; `dir` is the updates folder. */
export async function update({ jobs, today, dir = path.join(DATA, 'updates'), dryRun = false, get = fetch, pause = PAUSE, say = console.log }) {
  const statePath = path.join(dir, 'state.json');
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
  const { matches, clubs } = readMatches({ updates: readUpdates(dir) });
  const seasons = readSeasons(matches);
  const known = new Set(clubs.keys());
  const result = { stored: [], same: [], refused: [], failed: [], notes: [] };
  for (const [position, job] of jobs.entries()) {
    if (position) await wait(pause);
    const label = job.season ? `${job.division} ${job.season}` : job.division;
    const answer = await fetchFile(job.url, dryRun ? null : state[job.url], { get, pause });
    if (answer.same) { result.same.push(label); continue; }
    if (answer.failed) {
      result.failed.push(`${label}: ${answer.failed}`);
      if (answer.stop) { result.notes.push(`The site refused a request (${answer.failed}), so the other ${jobs.length - position - 1} files were not asked for.`); break; }
      continue;
    }
    let found;
    try { found = convert(answer.text, job.division, { season: job.season, today }); } catch (error) { result.refused.push(`${label}: ${error.message}`); continue; }
    let clean = true;
    for (const [season, rows] of [...found].sort((a, b) => byText(a[0], b[0]))) {
      const held = seasons.get(`${job.division}/${season}`)?.list ?? [];
      const { refuse, fresh } = problems(rows, job.division, held, known);
      if (refuse.length) { result.refused.push(`${job.division} ${season}: ${refuse.join('; ')}`); clean = false; continue; }
      if (fresh.length) result.notes.push(`${job.division} ${season}: new club names ${fresh.map((name) => `"${name}"`).join(', ')}. Check that none is another spelling of a club we have.`);
      const file = path.join(dir, job.division, `${season}.csv`);
      const text = csv(rows);
      // A finished season that we already hold in full needs no second copy.
      if (existsSync(file) ? readFileSync(file, 'utf8') === text : news(rows, job.division, held) === 0) { result.same.push(`${job.division} ${season}`); continue; }
      result.stored.push(`${job.division} ${season}: ${rows.length} matches, ${rows.length - held.length >= 0 ? '+' : ''}${rows.length - held.length}`);
      if (!dryRun) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); }
    }
    // A file with a refused season is asked for again next time.
    if (clean && answer.modified) state[job.url] = { modified: answer.modified };
    say(`${label}: checked`);
  }
  if (!dryRun && (result.stored.length || result.same.length)) { mkdirSync(dir, { recursive: true }); writeFileSync(statePath, `${JSON.stringify(Object.fromEntries(Object.entries(state).sort((a, b) => byText(a[0], b[0]))), null, 1)}\n`); }
  return result;
}

async function main(args) {
  const dryRun = args.includes('--dry-run');
  const at = args.indexOf('--only');
  const only = at >= 0 ? (args[at + 1] ?? '').split(',') : null;
  const valueAt = at >= 0 ? at + 1 : -1; // without --only no argument is excused
  const strange = args.filter((arg, index) => !['--dry-run', '--fill-gaps', '--only'].includes(arg) && index !== valueAt);
  if (strange.length || only?.some((id) => !LEAGUE.has(id))) { console.error('Usage: node scripts/football/update-football.mjs [--fill-gaps] [--dry-run] [--only T1,E0]'); process.exitCode = 2; return; }
  const today = new Date().toISOString().slice(0, 10);
  const root = path.resolve(DATA, '../../..');
  const gaps = args.includes('--fill-gaps') ? gapsIn(JSON.parse(readFileSync(path.join(root, 'frontend/analytics/football/data/index.json'), 'utf8'))) : [];
  const jobs = plan({ today, only, gaps });
  console.log(`Asking for ${jobs.length} files, one every ${PAUSE / 1000} seconds.`);
  const result = await update({ jobs, today, dryRun });
  for (const [title, list] of [['Stored', result.stored], ['Refused', result.refused], ['Not fetched', result.failed], ['Please check', result.notes]]) if (list.length) console.log(`\n${title}:\n${list.map((line) => `  ${line}`).join('\n')}`);
  console.log(`\nUnchanged: ${result.same.length}`);
  if (result.refused.length || result.failed.length) process.exitCode = 1;
  if (dryRun || !result.stored.length) { console.log(dryRun ? 'Dry run: nothing was written.' : 'Nothing new, so the pages were not rebuilt.'); return; }
  const built = ['build-football.mjs', 'lab/build-lab.mjs'].every((script) => spawnSync(process.execPath, [path.join(root, 'scripts/football', script)], { stdio: 'inherit' }).status === 0);
  if (!built) { console.error('The rebuild failed. Undo with: git checkout -- analytics/football/data/updates frontend/analytics/football/data frontend/analytics/football/lab/data'); process.exitCode = 1; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
