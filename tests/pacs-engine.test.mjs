import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { loadPacs, pacsWorkbook, PACS_URL } from './fixtures/pacs-runtime.mjs';

const SAMPLE = new URL('../analytics/dashboards/new-hr-collection/sources/pacs_sample_data.xlsx', import.meta.url);
const plain = (value) => JSON.parse(JSON.stringify(value));
const int = (text) => Number(text.replace(/,/g, ''));
const HEAD = ['Pers.no.', 'Adı Soyadı', 'Şirket Adı', 'Organizasyon Tanımı', 'Kart Okutma Tarihi', 'Giriş Cıkış Durum', 'İlk Giriş Saati', 'Son Çıkış Saati', 'Devam/devamsızlık metni'];

const pacs = loadPacs();
const source = pacs.XLSX.read(readFileSync(SAMPLE), { type: 'buffer' });
const rows = pacs.XLSX.utils.sheet_to_json(source.Sheets[source.SheetNames[0]], { header: 1, raw: true, defval: '' }).slice(1);

test('importing the documented PDKS workbook gives exactly the embedded sample, in any time zone', () => {
  const zone = process.env.TZ;
  try {
    for (const tz of ['Europe/Istanbul', 'America/New_York']) {
      process.env.TZ = tz;
      const workbook = pacs.XLSX.read(readFileSync(SAMPLE), { type: 'buffer', cellDates: true });
      const imported = pacs.processExcelWorkbook(workbook, 'pacs_sample_data.xlsx');
      assert.deepEqual(plain(imported.meta.warnings), []);
      assert.equal(imported.meta.rows_count, 22080);
      const byId = (persons) => plain(persons).sort((a, b) => a.pers_no.localeCompare(b.pers_no));
      assert.deepEqual(byId(imported.persons), byId(pacs.DATA.persons), tz);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});

test('overview figures match a separate count over the source workbook', () => {
  // August 2026, the period the page opens with. Column order as in the workbook.
  const excel = (iso) => Date.parse(iso) / 86400000 + 25569;
  const august = rows.filter((r) => r[7] >= excel('2026-08-01') && r[7] <= excel('2026-08-31'));
  const weekend = (r) => [0, 6].includes(new Date((r[7] - 25569) * 86400000).getUTCDay());
  const weekdays = august.filter((r) => !weekend(r));
  const kpi = pacs.kpis('kpiGrid');
  assert.equal(int(kpi['Monthly Workdays']), weekdays.length);
  assert.equal(weekdays.length, 21 * 120, 'August 2026 has 21 weekdays; 30 August is a Sunday');
  assert.equal(int(kpi['Annual Leave']), august.filter((r) => r[14] === 'Annual Leave').length);
  assert.equal(int(kpi['Business Travel']), august.filter((r) => r[14] === 'Business Travel').length);
  assert.ok(int(kpi['Business Travel']) > 0);
  assert.equal(int(kpi['No Swipe Days']), weekdays.filter((r) => r[9] === 'NO_INPUT_OUTPUT' && r[14] === '').length);
  assert.equal(int(kpi['Weekend Worked Days']), august.filter((r) => weekend(r) && r[9] !== 'NO_INPUT_OUTPUT').length);
  assert.equal(int(kpi['Present Days']), august.filter((r) => r[9] !== 'NO_INPUT_OUTPUT').length);
});

test('a holiday on a weekend adds no workday, a multi-day feast covers each of its days', () => {
  const app = loadPacs();
  const kpiFor = (month) => {
    app.elements.globalPeriod.value = month;
    app.elements.globalPeriod.fire('change');
    return app.kpis('kpiGrid');
  };
  const march = kpiFor('2026-03');
  assert.equal(int(march['Monthly Workdays']), 22 * 120);
  assert.equal(int(march['Public Holiday']), 120, 'only Friday 20 March is a weekday holiday');
  const may = kpiFor('2026-05');
  assert.equal(int(may['Public Holiday']), 5 * 120, '1, 19, 27, 28 and 29 May');

  // An imported workbook must know the inner days of a feast too.
  const data = app.processExcelWorkbook(pacsWorkbook(app, [HEAD, ['1', 'A', 'C', 'O', '28.05.2026', 'NO_INPUT_OUTPUT', '', '', '']]), 'x.xlsx');
  assert.deepEqual(plain(data.calendar['2026'].filter((e) => e.date.startsWith('2026-05-2')).map((e) => e.date)), ['2026-05-26', '2026-05-27', '2026-05-28', '2026-05-29']);
  assert.equal(data.calendar['2026'].length, 17);
});

test('Turkish and English headers match in any letter case', () => {
  const day = ['7', 'IŞIL İNCE', 'X', 'Y', '02.03.2026', 'OK', 0.35, '17:45', 'YILLIK İZİN'];
  for (const head of [HEAD, HEAD.map((h) => h.toLocaleUpperCase('tr')), HEAD.map((h) => h.toUpperCase()),
    ['Pers.no.', 'Full Name', 'Company', 'Organization', 'Card Date', 'Status', 'First Entry Time', 'Last Exit Time', 'Attendance Notes']]) {
    const [person] = pacs.processExcelWorkbook(pacsWorkbook(pacs, [head, day]), 'x.xlsx').persons;
    assert.deepEqual(plain(person), { pers_no: '7', ad_soyad: 'IŞIL İNCE', sirket_adi: 'X', organizasyon: 'Y', pozisyon: '', is_tanimi: '',
      days: [{ tarih: '2026-03-02', giris_saati: 8.4, cikis_saati: 17.75, giris_cikis_durum: 'OK', devam_metni: 'YILLIK İZİN', day_type: 'Leave' }] }, head.join('|'));
  }
});

test('unusable input is refused or reported, never turned into made-up hours', () => {
  const run = (...body) => pacs.processExcelWorkbook(pacsWorkbook(pacs, body), 'x.xlsx');
  assert.throws(() => run(HEAD.filter((h) => !h.includes('Saati')), ['1', 'A', 'B', 'C', '02.03.2026', 'OK', '']), /Missing required columns: First Entry Time.*Last Exit Time/);
  assert.throws(() => run(HEAD, ['1', 'A', 'B', 'C', '03/15/2026', 'OK', '08:00', '17:30', '']), /No row has both/);
  const data = run(HEAD, ['1', 'A', 'B', 'C', '02.03.2026', 'OK', '08:00', '17:30', ''], ['1', 'A', 'B', 'C', '02.03.2026', 'OK', '18:00', '19:00', ''],
    ['', 'A', 'B', 'C', '02.03.2026', 'OK', '', '', ''], ['2', 'A', 'B', 'C', '31.02.2026', 'OK', '', '', ''], ['3', 'A', 'B', 'C', '02.01.2025', 'OK', '08:00', '', '']);
  assert.equal(data.meta.rows_count, 3);
  assert.match(data.meta.warnings.join('\n'), /^2 rows were left out.*\n1 rows repeat.*\nThere are no built-in public holidays for 2025/);
  assert.equal(data.persons.find((p) => p.pers_no === '3').days[0].giris_cikis_durum, 'NO_OUTPUT', 'OK without an exit time is an entry-only day');
});

test('date and time cells: serials, text, date-times, SAP dates, nonsense', () => {
  const { parseExcelTimeFraction: time, parseExcelDateStr: date } = pacs;
  assert.equal(time(0.5), 12);
  assert.equal(time(46082.5), 12, 'a full date-time serial is not 46082 hours');
  assert.equal(time('02.03.2026 08:15'), 8.25);
  assert.equal(time('8.15'), 8.25);
  assert.equal(time('5:30 PM'), 17.5);
  assert.equal(time('12:30 am'), 0.5);
  assert.equal(time('99:99'), null);
  assert.equal(time(-1), null);
  assert.equal(date(46082), '2026-03-01');
  assert.equal(date(20260301), '2026-03-01');
  assert.equal(date('1/3/2026'), '2026-03-01');
  assert.equal(date('2026-02-30'), null);
  assert.equal(date(12), null);
});

test('every control acts once: one download, one question, one added rule', () => {
  const app = loadPacs();
  app.elements.downloadCsvBtn.fire('click');
  assert.equal(app.downloads.length, 1);
  Object.assign(app.byId('calNewDate'), { value: '2026-12-24' });
  Object.assign(app.byId('calNewCategory'), { value: 'Half Day' });
  Object.assign(app.byId('calNewHours'), { value: '4' });
  Object.assign(app.byId('calNewDesc'), { value: 'Test' });
  app.elements.calAddBtn.fire('click');
  assert.match(app.elements.settingsStatus.textContent, /Calendar rule added/);
  app.elements.calResetBtn.fire('click');
  assert.equal(app.prompts.length, 1);
});

test('CSV exports hold what the table shows, in a form Excel does not run', async () => {
  const app = loadPacs();
  app.DATA.persons[0].days.at(-1).devam_metni = '=HYPERLINK("http://x";"y")';
  app.STATE.orgDetailName = app.DATA.persons[0].organizasyon;
  app.STATE.orgStaffFilter = app.DATA.persons[0].pers_no;
  app.STATE.orgDayFilters = { gun: new Set(['Monday']) };
  app.showView('organizationView');
  app.elements.downloadOrgCsvBtn.fire('click');
  const lines = app.downloads[0].replace('\ufeff', '').split('\r\n');
  assert.equal(lines.length, 6, 'the header and the five Mondays of August');
  assert.ok(lines.slice(1).every((l) => l.split(';')[4] === 'Monday'));
  assert.match(lines[1], /;"'=HYPERLINK\(""http:\/\/x"";""y""\)"$/);
  assert.doesNotMatch(lines.join(';'), /;[+-]?\d+\.\d;/, 'no decimal point: Turkish Excel reads 9.5 as 9 May');

  app.showView('dashboardView');
  app.STATE.orgMatrixFilters = { orgName: new Set([app.DATA.organizations[0]]) };
  app.showView('dashboardView');
  app.elements.downloadCsvBtn.fire('click');
  const inOrg = app.DATA.persons.filter((p) => p.organizasyon === app.DATA.organizations[0]).length;
  assert.equal(app.downloads[1].split('\r\n').length, inOrg + 1);
});

test('person search never leaves another person on the page', () => {
  const app = loadPacs();
  app.showView('personView');
  app.elements.personSearch.value = 'aaron';
  app.elements.personSearch.fire('input');
  assert.equal(app.STATE.personPersNo, '1073');
  app.elements.personSearch.value = 'nobody at all';
  app.elements.personSearch.fire('input');
  assert.match(app.elements.personKpiGrid.innerHTML, /No employee matches/);
  assert.equal(app.elements.personDayTable.innerHTML, '');
});

test('period and fill mode redraw the organization view that is open', () => {
  const app = loadPacs();
  app.showView('organizationView');
  const before = app.elements.orgKpiGrid.innerHTML;
  app.elements.globalPeriod.value = '2026-05';
  app.elements.globalPeriod.fire('change');
  const may = app.elements.orgKpiGrid.innerHTML;
  assert.notEqual(may, before);
  assert.match(app.elements.orgDayTable.innerHTML, /Filled via procedure 13:00/, 'an imputed time is marked in this ledger as well');
  app.groups['.js-fill-mode [data-fill-mode]'].find((b) => b.dataset.fillMode === 'normal').fire('click');
  assert.notEqual(app.elements.orgKpiGrid.innerHTML, may);
});

test('the rules page states its thresholds', () => {
  const app = loadPacs();
  app.showView('rulesView');
  assert.match(app.elements.rulesContent.innerHTML, /Late arrival threshold: <span class="formula">08:30</);
  assert.match(app.elements.rulesContent.innerHTML, /Early departure threshold: <span class="formula">17:00</);
});

test('loading a workbook clears filters of the previous one, shows warnings and never runs cell text', async () => {
  const app = loadPacs();
  app.elements.orgFilter.value = app.DATA.organizations[0];
  app.elements.orgFilter.fire('change');
  const evil = '<img src=x onerror=alert(1)>';
  const book = pacsWorkbook(app, [HEAD, ['1', evil, evil, evil, '02.01.2025', 'OK', '08:00', '17:30', evil]]);
  const bytes = app.XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  await app.handlePDKSExcelUpload({ name: 'test.xlsx', arrayBuffer: async () => bytes });
  assert.match(app.elements.pacsUploadStatus.innerHTML, /loaded successfully/);
  assert.equal(app.kpis('kpiGrid')['Staff Count'], '1');
  assert.equal(app.elements.importWarnings.hidden, false);
  assert.match(app.elements.importWarnings.textContent, /2025/);
  for (const view of ['organizationView', 'personView', 'calendarDetailView', 'settingsView']) app.showView(view);
  for (const node of Object.values(app.elements)) assert.doesNotMatch(node.innerHTML, /<img src=x/i, node.id);
});

test('portable export reopens with the same records', () => {
  const app = loadPacs();
  app.downloadPortablePACS();
  const copy = loadPacs({ html: app.downloads[0] });
  assert.deepEqual(plain(copy.DATA), plain(app.DATA));
  assert.deepEqual(copy.kpis('kpiGrid'), app.kpis('kpiGrid'));
});

test('the page stays light: the sample is packed', () => {
  assert.ok(statSync(PACS_URL).size < 900_000, 'was 8.5 MB while every person-day repeated 13 field names');
});
