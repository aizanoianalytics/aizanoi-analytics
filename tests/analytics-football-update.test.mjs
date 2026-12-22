// The updater against a pretend site: file formats, refusals, gap filling and politeness. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { COLUMNS, convert, decode, gapsIn, isoOf, plan, problems, update } from '../scripts/football/update-football.mjs';
import { overlay, readMatches, readSeasons, readUpdates } from '../scripts/football/matches.mjs';

const base = readMatches({ updates: [] });
const season = (key) => readSeasons(base.matches).get(key).list;
const slash = (iso, short = false) => { const [year, month, day] = iso.split('-'); return `${day}/${month}/${short ? year.slice(2) : year}`; };
const HEAD = 'Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,HS,AS,B365H,B365D,B365A,MaxH,MaxD,MaxA';
const asSite = (list, { short = false } = {}) => `\uFEFF${HEAD}\r\n${list.map((m) => [m.division, slash(m.date, short), '20:00', m.home.raw, m.away.raw, m.fh, m.fa, m.fh > m.fa ? 'H' : m.fh < m.fa ? 'A' : 'D', '', '', '', 9, 7, '1.50', 4, 6, 1.6, 4.2, 6.5].join(',')).join('\r\n')}\r\n,,,,,,,,,,,,,,,,,,\r\n`;
const reply = (body, { status = 200, headers = {} } = {}) => new Response(status === 304 ? null : body, { status, headers });
const run = async (jobs, get, today = '2026-09-10') => { const dir = mkdtempSync(path.join(tmpdir(), 'football-')); try { return { dir, result: await update({ jobs, today, dir, get, pause: 0, say: () => {} }), updates: readUpdates(dir), state: existsSync(path.join(dir, 'state.json')) ? JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8')) : {} }; } finally { rmSync(dir, { recursive: true }); } };

test('dates, old encodings and column spellings of the site are read', () => {
  assert.deepEqual(['14/08/2026', '9/5/04', '31/02/2024', '2024-05-01'].map(isoOf), ['2026-08-14', '2004-05-09', null, null]);
  assert.equal(decode(Buffer.from([0x4b, 0x92, 0x73])), 'K\u2019s');
  const old = 'Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,BbMxH,BbMxD,BbMxA,B365H,B365D,B365A\nT1,16/08/03,Fenerbahce,Istanbulspor,2,1,H,1.4,5,9,1.33,4.5,8\n,,,,,,,,,,,,\n';
  const [row] = convert(old, 'T1', { season: '2003-04', today: '2026-01-01' }).get('2003-04');
  assert.deepEqual([row.MatchDate, row.OddHome, row.MaxAway, row.HomeShots, row.MatchTime], ['2003-08-16', '1.33', '9', '', '']);
  const extra = 'Country,League,Season,Date,Time,Home,Away,HG,AG,Res,PSCH,PSCD,PSCA\nBrazil,Serie A,2025,01/06/2025,20:30,Flamengo RJ,Santos,1,1,D,1.5,4,7\n';
  const [brazil] = convert(extra, 'BRA', { today: '2026-01-01' }).get('2025');
  assert.deepEqual([brazil.HomeTeam, brazil.OddDraw, brazil.MatchTime], ['Flamengo RJ', '4', '20:30:00']);
});

test('a file that is not what it should be is refused with a reason', () => {
  const file = (row) => `${HEAD}\n${row}`;
  const attempt = (row, options = {}) => () => convert(file(row), 'T1', { season: '2026-27', today: '2026-09-10', ...options });
  assert.throws(() => convert('<html>Service unavailable</html>', 'T1', { today: '2026-09-10' }), /no column/);
  assert.throws(attempt('E0,14/08/2026,20:00,Arsenal,Leeds,1,0,H'), /division "E0"/);
  assert.throws(attempt('T1,14/08/2025,20:00,Goztep,Rizespor,1,0,H'), /not in season/);
  assert.throws(attempt('T1,14/08/2026,20:00,Goztep,Rizespor,1,0,A'), /marked "A"/);
  assert.throws(attempt('T1,14/10/2026,20:00,Goztep,Rizespor,1,0,H'), /after today/);
  assert.equal(attempt('T1,20/09/2026,20:00,Goztep,Rizespor,,,')().size, 0, 'a fixture without a score is left out');
});

test('an unknown spelling of a club we hold is refused instead of doubling its matches', () => {
  const held = season('T1/2023-24');
  const rows = convert(asSite(held).replaceAll('Buyuksehyr', 'Basaksehir FK'), 'T1', { season: '2023-24', today: '2026-09-10' }).get('2023-24');
  const { refuse } = problems(rows, 'T1', held, new Set(base.clubs.keys()));
  assert.match(refuse.join(' '), /"Basaksehir FK" looks like our "Buyuksehyr".*ALIASES\.TUR/);
});

test('filling a season adds only the missing matches and keeps what the old row knew', async () => {
  const full = season('T1/2023-24');
  // Pretend that half of the season is missing here, and that the site has all of it.
  const header = COLUMNS;
  const known = full.filter((_, index) => index % 2).map((m) => header.map((name) => ({ Division: 'T1', MatchDate: m.date, HomeTeam: m.home.raw, AwayTeam: m.away.raw, FTHome: String(m.fh), FTAway: String(m.fa), HomeCorners: '11' })[name] ?? ''));
  const site = convert(asSite(full, { short: true }), 'T1', { season: '2023-24', today: '2026-09-10' }).get('2023-24').map((row) => header.map((name) => row[name] ?? ''));
  const { rows, counts } = overlay(header, known, [{ division: 'T1', season: '2023-24', header, rows: site }]);
  assert.deepEqual([rows.length, counts], [380, { added: 190, replaced: 190 }]);
  const corners = header.indexOf('HomeCorners');
  assert.equal(rows.filter((row) => row[corners] === '11').length, 190);
  assert.ok(rows.every((row) => row[header.indexOf('HomeShots')] === '9'));
});

test('the updater stores news, skips what it holds and remembers when files changed', async () => {
  const held = season('T1/2026-27');
  const fresh = [...held, { ...held[0], date: '2026-09-07', home: { raw: 'Galatasaray' }, away: { raw: 'Fenerbahce' }, fh: 2, fa: 2 }];
  const jobs = plan({ today: '2026-09-10', only: ['T1', 'I1'] });
  assert.deepEqual(jobs.map(({ url }) => url), ['https://www.football-data.co.uk/mmz4281/2627/I1.csv', 'https://www.football-data.co.uk/mmz4281/2627/T1.csv']);
  const asked = [];
  const { result, updates, state } = await run(jobs, async (url) => { asked.push(url); return url.endsWith('T1.csv') ? reply(asSite(fresh), { headers: { 'last-modified': 'Tue, 08 Sep 2026 10:00:00 GMT' } }) : reply(asSite(season('I1/2026-27'))); });
  assert.equal(asked.length, 2);
  assert.deepEqual(result.stored, [`T1 2026-27: ${fresh.length} matches, +1`]);
  assert.deepEqual(result.same, ['I1 2026-27']);
  assert.deepEqual(updates.map((item) => [item.division, item.season, item.rows.length]), [['T1', '2026-27', fresh.length]]);
  assert.equal(state['https://www.football-data.co.uk/mmz4281/2627/T1.csv'].modified, 'Tue, 08 Sep 2026 10:00:00 GMT');
  const merged = readMatches({ updates });
  assert.equal(merged.matches.length, base.matches.length + 1);
  assert.deepEqual([merged.matches.at(-1).home.name, merged.matches.at(-1).fh], ['Galatasaray', 2]);
});

test('a refusal by the site ends the run, a passing error is tried again, a bad file changes nothing', async () => {
  const jobs = plan({ today: '2026-09-10' });
  let calls = 0;
  const refused = await run(jobs, async () => { calls += 1; return reply('no', { status: 403 }); });
  assert.equal(calls, 1);
  assert.match(refused.result.notes.join(), /other 37 files were not asked for/);
  calls = 0;
  const shaky = await run(jobs.slice(0, 1), async () => { calls += 1; return calls < 3 ? reply('', { status: 503 }) : reply('<html></html>'); });
  assert.equal(calls, 3);
  assert.equal(shaky.result.refused.length, 1);
  assert.equal(shaky.updates.length, 0);
});

test('the plan covers this season, summer corrections and the gaps in the index', () => {
  const july = plan({ today: '2026-08-01', only: ['E0'] });
  assert.deepEqual(july.map((job) => job.season), ['2025-26', '2026-27']);
  assert.equal(plan({ today: '2026-05-01', only: ['E0'] })[0].season, '2025-26');
  assert.match(plan({ today: '2026-09-10', only: ['SUI'] })[0].url, /\/new\/SWZ\.csv$/);
  const index = { leagues: [{ id: 'T1', extra: false, missing: ['2009-10'], seasons: [['2002-03', 130, 306, 18, 'partial'], ['2003-04', 306, 306, 18, 'full']] }, { id: 'BRA', extra: true, missing: ['2015'], seasons: [] }] };
  const gaps = gapsIn(index);
  assert.deepEqual(gaps.map((gap) => gap.season), ['2009-10', '2002-03']);
  assert.ok(plan({ today: '2026-09-10', only: ['T1'], gaps }).some((job) => job.url.endsWith('/0910/T1.csv')));
});
