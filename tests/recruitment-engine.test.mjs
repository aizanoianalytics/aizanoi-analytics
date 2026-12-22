// Behaviour of the Recruitment dashboard: these tests run the page's own code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRecruitment } from './fixtures/recruitment-runtime.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const app = loadRecruitment();
app.run('applyPayload(readEmbeddedPayload())');
const HEAD = plain(app.run('RECRUITMENT_WORKBOOK_HEADERS'));

function requisitions(page, rows) {
  const sheet = page.XLSX.utils.aoa_to_sheet([HEAD, ...rows]);
  for (const address of Object.keys(sheet)) if (sheet[address].t === 'n' && /^[JM]/.test(address)) sheet[address].z = 'dd.mm.yyyy';
  return page.XLSX.write({ SheetNames: ['db'], Sheets: { db: sheet } }, { type: 'array', bookType: 'xlsx' });
}
const row = (o) => HEAD.map((h) => o[h] ?? '');

function withZone(zone, fn) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  return Promise.resolve(fn()).finally(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
}

test('an imported workbook keeps its days and months in the portable copy, in Türkiye too', async () => {
  for (const zone of ['Europe/Istanbul', 'UTC', 'America/New_York']) {
    await withZone(zone, async () => {
      const page = loadRecruitment();
      page.context.bytes = requisitions(page, [row({ ptf: '1', unit: 'U', status: 'Closed', position_start_date: 46082, offer_date: 46113 })]); // 01.03.2026, 01.04.2026
      await page.run('ingestRecruitmentWorkbook(bytes, "x.xlsx")');
      page.context.copy = JSON.parse(JSON.stringify(page.run('state.portablePayload')));
      page.run('applyPayload(copy)');
      const [record] = plain(page.run('state.records'));
      assert.equal(record.month, '2026-03', zone);
      assert.equal(page.run('formatDate(state.records[0].position_start_date)'), '01.03.2026', zone);
      assert.equal(page.run('formatDate(state.records[0].offer_date)'), '01.04.2026', zone);
      assert.match(record.search_text, /2026-03-01/);
    });
  }
});

test('summary cards and tables agree with a separate count of the embedded rows', () => {
  const rows = JSON.parse(app.byId('igatsEmbeddedData').textContent).rows;
  const at = (name) => HEAD.indexOf(name);
  const closed = rows.filter((r) => r[at('status')] === 'Closed').length;
  const cards = app.elements.kpiGrid.innerHTML;
  assert.match(cards, new RegExp(`Kapanan / Dolan[\\s\\S]*?kpi-value">${closed.toLocaleString('tr-TR')}<`));
  assert.match(app.elements.datasetMeta.textContent, /uydurma örnek veri/);
  app.run('renderRecords()');
  const firstClosed = app.elements.recordsTableBody.innerHTML.match(/<span class="pill ([\w-]+)">Kapatıldı<\/span>/);
  assert.equal(firstClosed[1], 'pill-green', 'a filled requisition is not shown like a cancelled one');
});

test('pivot sorts by every column, empty averages last, and its CSV is the same table', () => {
  app.run('state.cumulativeSortCol = "avg_time"; state.cumulativeSortAsc = true');
  const averages = plain(app.run('cumulativeGroups(filteredRecords()).map(g => g.avgDays)'));
  assert.deepEqual(averages, [...averages].sort((a, b) => (a === null) - (b === null) || a - b));
  app.run('state.cumulativeSearch = "aviation"; state.records[0].unit = "=1+1;\\"Aviation\\""; exportCumulativeCSV()');
  const lines = app.downloads.at(-1).replace('\uFEFF', '').split('\r\n');
  assert.equal(lines.length, 1 + app.run('cumulativeGroups(filteredRecords()).length'));
  assert.ok(lines[0].startsWith('Grup;Toplam_Talep;'));
  assert.ok(lines.some((l) => l.startsWith(`"'=1+1;""Aviation""";1;`)), 'formula text is neutralised and quoted');
  app.run('state.cumulativeSearch = ""; applyPayload(readEmbeddedPayload())');
});

test('the 60-day limit starts on day 61', () => {
  app.run('globalThis.sixty = addDays(istanbulToday(), -60); globalThis.sixtyOne = addDays(istanbulToday(), -61)');
  assert.equal(app.run('openAgeDays({ position_start_date: sixty })'), 60);
  assert.equal(app.run('openAgeDays({ position_start_date: sixtyOne }) > 60'), true);
  assert.equal(app.run('openAgeDays({ position_start_date: "" })'), null);
});

test('report backlog is what was open at the end of the period, not what is open today', () => {
  const page = loadRecruitment();
  const headers = HEAD.slice(1);
  page.context.data = { headers, rows: [
    { status: 'Closed', position_start_date: '05.01.2025', offer_date: '10.06.2025', hired_employee: 'X' }, // open at the end of March
    { status: 'Closed', position_start_date: '05.01.2025', offer_date: '10.02.2025', hired_employee: 'X' }, // filled before
    { status: 'Open', position_start_date: '20.03.2025' }, // open, young
    { status: 'Open', position_start_date: '01.05.2025' }, // not yet opened
    { status: 'Cancelled', position_start_date: '05.01.2025' }, // no end date to go by
  ].map((o) => headers.map((h) => o[h] ?? '')) };
  page.run('applyPayload(data)');
  assert.equal(page.run('mrRecruitment(["2025-03"], false).openAtEnd.length'), 2);
  assert.equal(page.run('mrRecruitment(["2025-03"], false).sla.length'), 1);
  // A month still running is measured today, not on its last day.
  page.run('state.records = [{ status: "Open", position_start_date: addDays(istanbulToday(), -59) }]');
  assert.equal(page.run('mrRecruitment([mrKey(istanbulToday())], false).sla.length'), 0);
});

test('offer acceptance counts only candidates who went on from the offer stage', () => {
  const page = loadRecruitment();
  const head = plain(page.run('CT_HEADERS'));
  const candidates = [
    { 'Ad Soyad': 'A', Sonuç: 'Olumlu' },
    { 'Ad Soyad': 'B', Sonuç: 'Olumsuz', 'Elenen Aşama': 'Teklif', 'Eleme Nedeni': 'Aday vazgeçti' },
    { 'Ad Soyad': 'C', Sonuç: 'Olumsuz', 'Elenen Aşama': 'Teklif', 'Eleme Nedeni': 'Ücret beklentisi' },
    { 'Ad Soyad': 'D', Sonuç: 'Süreç devam ediyor', 'Elenen Aşama': 'Teklif' },
    { 'Ad Soyad': 'E', Sonuç: 'Olumsuz', 'Elenen Aşama': 'Evrak Kontrolü' },
    { 'Ad Soyad': 'F', Sonuç: 'Olumsuz', 'Elenen Aşama': 'CV Ön Eleme' },
  ].map((o) => head.map((h) => o[h] ?? (h === 'Pozisyon' ? 'P' : '')));
  page.context.found = { matrix: [head, ...candidates], headerRow: 0, sheetName: 'S' };
  page.run('loadCandidateTracking(found, "c.xlsx")');
  const outcome = Object.fromEntries(plain(page.run('ct.rows.map(r => [r.name, [r.offered, r.accepted, r.declined, r.pending]])')));
  assert.deepEqual(outcome, {
    A: [true, true, false, false], B: [true, false, true, false], C: [true, false, true, false],
    D: [true, false, false, true], E: [true, true, false, false], F: [false, false, false, false],
  });
});

test('salary, workday and date text', () => {
  const money = (v) => app.run(`ctMoney(${JSON.stringify(v)})`);
  assert.deepEqual([45000, '45.000 TL', '₺45.000,50', '45,000', '60k', '45 bin', '62,5 bin TL', 'görüşülecek', '40.000-50.000'].map(money),
    [45000, 45000, 45000.5, 45000, 60000, 45000, 62500, null, null]);
  assert.deepEqual(plain(app.run('[...parseWorkdays("Pazartesi, Salı")]')), [1, 2]);
  assert.deepEqual(plain(app.run('[...parseWorkdays("Pazartesi;Salı;")]')), [1, 2]);
  for (const [value, day] of [['01.03.2026', '2026-03-01'], ['1 Mart 2026', '2026-03-01'], [1032026, '2026-03-01'], [46082, '2026-03-01'], ['31.02.2026', null], ['IŞIL', null]]) {
    assert.equal(app.run(`(d => d && toIsoDay(d))(parseAnyDate(${JSON.stringify(value)}))`), day, String(value));
  }
});

test('internship end date: holidays, half days and chosen weekdays', () => {
  const end = (start, days, weekdays) => app.run(`toIsoDay(calcInternEndDate(parseAnyDate("${start}"), ${days}, parseWorkdays("${weekdays}")))`);
  assert.equal(end('25.05.2026', 1, ''), '2026-05-25');
  // Mon 25 (1), eve 26 (1.5), feast 27-29, weekend, Mon 1 June (2.5), Tue 2 June (3.5)
  assert.equal(end('25.05.2026', 3, ''), '2026-06-02');
  assert.equal(end('01.06.2026', 2, 'Cuma'), '2026-06-12');
  assert.throws(() => end('30.12.2030', 20, ''), /2026-2030/);
});

test('imported text never becomes markup, chart figures are in the accessible name', async () => {
  const page = loadRecruitment();
  const evil = '<img src=x onerror=alert(1)>';
  page.context.bytes = requisitions(page, [row(Object.fromEntries(HEAD.map((h) => [h, evil]))), row({ unit: 'U', status: 'Open', position_start_date: 46082 })]);
  await page.run('ingestRecruitmentWorkbook(bytes, "x.xlsx")');
  for (const node of Object.values(page.elements)) assert.doesNotMatch(node.innerHTML, /<img src=x/, node.id);
  assert.match(page.elements.departmentBars.innerHTML, /role="img" aria-label="U: Açık 1"/);
  assert.match(page.elements.intakeHeatmap.innerHTML, /role="img" aria-label="U · Mar 2026: 1 talep"/);
});
