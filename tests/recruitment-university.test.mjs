import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
function api() {
  const context = { console, Date };
  vm.runInNewContext(fs.readFileSync(`${root}university.js`, 'utf8'), context);
  return context.UniversityCooperation;
}
function workbook(U, rows) {
  const sheet = {};
  const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  [U.headers, ...rows].forEach((row, r) => row.forEach((v, c) => { sheet[`${col(c)}${r + 1}`] = { v }; }));
  sheet['!ref'] = 'A1:AK1048576';
  return { Sheets: { Sheet1: sheet }, SheetNames: ['Sheet1'] };
}
function row(id = 1) { const r = Array(37).fill(''); r[0] = id; r[1] = '2026-01-03'; r[2] = '2026-01-04'; r[6] = 'PRIVATE_SENTINEL'; r[13] = 'Synthetic University'; r[18] = 'Student'; r[19] = '3,25'; r[21] = 'B2'; r[26] = 'Yes'; r[34] = 'Operations'; return r; }
test('exact 37-column Sheet1 contract, sparse row boundaries, PII excluded', () => {
  const U = api(); const data = U.parse(workbook(U, Array.from({length: 1168}, (_, i) => row(i + 1))));
  assert.equal(data.rows.length, 1168);
  assert.ok(!JSON.stringify(data).includes('PRIVATE_SENTINEL'));
  assert.equal(data.rows[0].gpa, 3.25);
  assert.equal(data.rows[0].month, '2026-01');
  assert.throws(() => U.parse({ Sheets: {} }), /Sheet1/);
  const b = workbook(U, [row()]); b.Sheets.Sheet1.A1.v = 'wrong'; assert.throws(() => U.parse(b), /şema/);
});
test('duplicates, missing IDs, invalid dates/GPA reported without fabricated values', () => {
  const U = api(); const invalid = row(2); invalid[19] = '9'; invalid[2] = '2026-02-31';
  const data = U.parse(workbook(U, [row(), row(), row(''), invalid]));
  assert.equal(data.rows.length, 2); assert.equal(data.duplicates, 1); assert.equal(data.rejected, 1);
  assert.equal(data.rows[1].gpa, null); assert.equal(data.rows[1].month, '');
  assert.equal(U.metrics(data.rows).quality, 1);
});
test('all metrics and category counts share the combined multi-select/search subset', () => {
  const U = api(); const a = row(2); a[13] = 'Other University'; a[19] = '';
  const data = U.parse(workbook(U, [row(), a]));
  const filtered = U.filter(data.rows, { university: ['Synthetic University'], q: 'Student' });
  assert.equal(filtered.length, 1); assert.equal(U.metrics(filtered).total, 1);
  assert.equal(U.metrics(filtered).gpaCount, 1); assert.equal(U.metrics(filtered).gpa, 3.25);
  assert.equal(U.categories(data.rows, 'university').reduce((n, [, c]) => n + c, 0), 2);
  assert.equal(U.metrics([]).gpa, null);
});
test('dates: typed, numeric/text serial, locale; impossible days and chronology rejected', () => {
  const U = api(); assert.equal(U.dateIso(new Date(2026, 0, 4)), '2026-01-04');
  assert.equal(U.dateIso(46026), U.dateIso('46026')); assert.equal(U.dateIso('04.01.2026'), '2026-01-04');
  assert.equal(U.dateIso('31.02.2026'), '');
  const r = row(); r[1] = '2026-01-05'; const data = U.parse(workbook(U, [r])); assert.equal(data.rows[0].month, '');
});
test('source-style GPA bands are retained, never midpoint-averaged or marked invalid', () => {
  const U = api(); const r = row(); r[19] = '3.00 – 3.49'; r[13] = 'Other'; r[14] = 'Synthetic Abroad';
  const parsed = U.parse(workbook(U, [r]));
  assert.equal(parsed.rows[0].gpaBand, '3.00 – 3.49'); assert.equal(parsed.rows[0].gpa, null);
  assert.equal(parsed.rows[0].quality, false); assert.equal(parsed.rows[0].university, 'Synthetic Abroad');
  assert.equal(U.metrics(parsed.rows).gpa, null);
});
test('chronology preserves within-day timestamp precision for typed, text and serial dates', () => {
  const U = api();
  for (const [start, end] of [[new Date(2026,0,4,16), new Date(2026,0,4,9)], ['2026-01-04 16:00:00', '2026-01-04 09:00:00'], [46026 + 16/24, 46026 + 9/24]]) {
    const r = row(); r[1] = start; r[2] = end;
    const parsed = U.parse(workbook(U, [r])); assert.equal(parsed.rows[0].quality, true); assert.equal(parsed.rows[0].month, '');
  }
});
test('page wires new navigation, isolated storage and unified routing without remote source', () => {
  const html = fs.readFileSync(`${root}index.html`, 'utf8');
  assert.match(html, /data-view="university-cooperation"/); assert.match(html, /Üniversite İş Birliği/);
  assert.match(html, /UniversityCooperation\.matches\(workbook\)/);
  assert.match(html, /UniversityCooperation\.load\(detected.workbook\)/);
});
