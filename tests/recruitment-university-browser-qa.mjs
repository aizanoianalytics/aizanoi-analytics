import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
const html = readFileSync(`${root}index.html`, 'utf8');
const c = {URL};
const start = html.indexOf('var XLSX={};function make_xlsx_lib');
vm.runInNewContext(html.slice(start, html.indexOf('</script>', start)), c);
vm.runInNewContext(readFileSync(`${root}university.js`, 'utf8'), c);
const makeBook = (count, bad = false) => {
  const rows = Array.from({length: count}, (_, i) => { const r = Array(37).fill(''); r[0] = i + 1; r[1] = '2026-01-03'; r[2] = '2026-01-04'; r[6] = 'PRIVATE_SENTINEL'; r[13] = i % 2 ? 'Synthetic B' : 'Synthetic A'; r[16] = '<img src=x onerror=alert(1)>'; r[18] = 'Student'; r[19] = '3.25'; r[21] = 'B2'; r[34] = '=HYPERLINK("bad")'; return r; });
  const b = c.XLSX.utils.book_new(); c.XLSX.utils.book_append_sheet(b, c.XLSX.utils.aoa_to_sheet([bad ? ['wrong'] : c.UniversityCooperation.headers, ...rows]), 'Sheet1');
  return Buffer.from(c.XLSX.write(b, {type: 'buffer', bookType: 'xlsx'}));
};
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined});
const evidence = [];
try {
  for (const width of [1440, 768, 390, 320]) {
    const context = await browser.newContext({viewport: {width, height: 1000}, isMobile: width < 600, hasTouch: width < 600});
    const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const sourceRequests = [];
    await context.route('https://igairportaero-my.sharepoint.com/**', async route => {
      sourceRequests.push(route.request().url());
      if (new URL(route.request().url()).searchParams.get('download') === '1') await route.fulfill({status: 200, headers: {'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="source.xlsx"'}, body: makeBook(2)});
      else await route.fulfill({status: 200, contentType: 'text/html', body: '<title>Synthetic source viewer</title>'});
    });
    const open = async () => { await page.evaluate(() => { document.getElementById('internPageLock').hidden = true; }); await page.locator('[data-view="university-cooperation"]').click(); };
    const importFile = async payload => { await page.locator('#universityPanel [data-go-view="import"]').click(); await page.locator('#unifiedExcelInput').setInputFiles(payload); };
    await page.goto(`${process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173'}/${root.replace('frontend/', '')}?universityqa=1`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '8');
    assert.equal(await page.locator('#internPageLock').isVisible(), true);
    await open(); // Test-only bypass after proving the gate. Not authentication coverage.
    assert.match(await page.locator('#universityState').textContent(), /Sentetik demo/);
    const otherBefore = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k, localStorage.getItem(k)])));
    assert.equal(await page.locator('#universityPanel input[type=file], #universitySourceUrl, #universitySourceSave').count(), 0);
    assert.equal(await page.locator('#globalFilterBar').isVisible(), false);
    assert.deepEqual(sourceRequests, []);
    const source = c.UniversityCooperation.sourceUrl;
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), source);
    assert.equal(await page.locator('#universityLiveDownload').getAttribute('href'), `${source}&download=1`);
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('rel'), 'noopener noreferrer');
    const popupPromise = context.waitForEvent('page'); await page.locator('#universityLiveOpen').click(); const popup = await popupPromise;
    await popup.waitForLoadState(); assert.equal(await popup.title(), 'Synthetic source viewer'); assert.equal(await popup.evaluate(() => window.opener), null); await popup.close();
    const sourceDownloadPromise = page.waitForEvent('download'); await page.locator('#universityLiveDownload').click(); const sourceDownload = await sourceDownloadPromise;
    const sourceBook = c.XLSX.read(readFileSync(await sourceDownload.path()), {type: 'buffer'});
    assert.equal(c.XLSX.utils.sheet_to_json(sourceBook.Sheets.Sheet1, {header: 1}).length, 3);
    assert.equal(new URL(sourceRequests.at(-1)).searchParams.get('e'), 'FJz5vj');
    const payload = {name: 'synthetic.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeBook(31)};
    await importFile(payload);
    await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('31 / 31'));
    assert.match(await page.locator('#universityState').textContent(), /Yerel Excel verisi/);
    assert.equal(await page.locator('#universityTable tr').count(), 25);
    assert.equal(await page.locator('#universityTable img').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem(UniversityCooperation.storageKey).includes('PRIVATE_SENTINEL')), false);
    await page.locator('#universityNext').click(); assert.equal(await page.locator('#universityTable tr').count(), 6);
    const uni = page.locator('[data-university-filter="university"]');
    await uni.locator('.multi-filter-trigger').click();
    await uni.getByRole('button', {name:'Temizle', exact:true}).click();
    await uni.locator('input[type=checkbox][value="Synthetic A"]').check();
    assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/); // Draft has no side effects.
    await uni.getByRole('button', {name:'Uygula', exact:true}).click();
    assert.match(await page.locator('#universityCount').textContent(), /^16 \/ 31/);
    assert.equal(await page.locator('#universityKpis h3').first().textContent(), '16');
    await page.locator('#universityFrom').fill('2026-01-05'); assert.match(await page.locator('#universityCount').textContent(), /^0 \/ 31/);
    await page.locator('#universityFrom').fill('2026-01-04'); await page.locator('#universityTo').fill('2026-01-04');
    await page.locator('#universitySearch').fill('Student'); assert.match(await page.locator('#universityCount').textContent(), /^16 \/ 31/);
    await page.locator('[data-view="intern-recruitment"]').click(); await page.locator('[data-view="university-cooperation"]').click();
    assert.match(await page.locator('#universityCount').textContent(), /^16 \/ 31/); // Tab navigation preserves filters.
    const downloadPromise = page.waitForEvent('download'); await page.locator('#universityExport').click(); const download = await downloadPromise;
    const exported = c.XLSX.read(readFileSync(await download.path()), {type: 'buffer'});
    const exportedRows = c.XLSX.utils.sheet_to_json(exported.Sheets[exported.SheetNames[0]], {header: 1});
    assert.equal(exportedRows.length, 17); assert.ok(!JSON.stringify(exportedRows).includes('PRIVATE_SENTINEL'));
    assert.ok(!Object.values(exported.Sheets[exported.SheetNames[0]]).some(v => v?.f));
    await page.locator('#universitySearch').fill('NO_MATCH'); assert.equal(await page.locator('#universityEmpty').isVisible(), true);
    await page.locator('#universityClear').click(); assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    assert.equal(await page.locator('#universityFrom').inputValue(), ''); assert.equal(await page.locator('#universityTo').inputValue(), '');
    await importFile(payload); await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('31 / 31'));
    await importFile({...payload, name:'invalid.xlsx', buffer:makeBook(1,true)});
    await page.waitForFunction(() => document.getElementById('unifiedImportResult').textContent.includes('❌'));
    await page.locator('[data-view="university-cooperation"]').click(); assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    if (width === 1440) {
      await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) { if (key === UniversityCooperation.storageKey) throw new DOMException('Quota', 'QuotaExceededError'); return original.call(this, key, value); }; });
      await importFile({...payload, name:'replacement.xlsx', buffer:makeBook(2)});
      await page.waitForFunction(() => document.getElementById('unifiedImportResult').textContent.includes('kaydedilemedi'));
      await page.locator('[data-view="university-cooperation"]').click(); assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    }
    await page.reload({waitUntil:'domcontentloaded'}); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '31'); await open();
    const widthState = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth, client:document.documentElement.clientWidth, shadow:getComputedStyle(document.querySelector('#universityKpis .card')).boxShadow}));
    assert.ok(widthState.scroll <= widthState.client + 1, JSON.stringify(widthState)); assert.notEqual(widthState.shadow, 'none');
    await page.locator('#universityPanel').evaluate(async el => { await Promise.all(el.getAnimations({subtree:true}).map(a => a.finished.catch(() => {}))); });
    await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'});
    const violations = await page.evaluate(async () => (await axe.run(document.getElementById('universityPanel'), {runOnly:{type:'tag',values:['wcag2a','wcag2aa']}})).violations.filter(v => ['serious','critical'].includes(v.impact)).map(v => ({id:v.id, nodes:v.nodes.map(n => ({target:n.target,summary:n.failureSummary}))})));
    assert.deepEqual(violations, []);
    if (process.env.UNIVERSITY_QA_EVIDENCE) await page.screenshot({path:`${process.env.UNIVERSITY_QA_EVIDENCE}/university-${width}.png`,fullPage:true});
    page.once('dialog', d => d.accept()); await page.locator('#universityReset').click(); assert.match(await page.locator('#universityState').textContent(), /Sentetik demo/);
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), source);
    const otherAfter = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k,localStorage.getItem(k)])));
    assert.deepEqual(otherAfter, otherBefore);
    if (width === 1440) {
      const portableDownload = page.waitForEvent('download'); await page.locator('#downloadPortableHtmlButton').click();
      const file = await portableDownload; const bytes = readFileSync(await file.path(),'utf8');
      assert.ok(bytes.includes(source)); assert.ok(!bytes.includes('<script src="university.js"></script>'));
      const portablePath = `${await file.path()}.html`; writeFileSync(portablePath,bytes);
      const portable = await context.newPage(); await portable.goto(`file://${portablePath}`); await portable.waitForFunction(() => document.getElementById('universityBadge')?.textContent === '8'); await portable.close(); unlinkSync(portablePath);
      // Prior release persisted only a month: never invent a completion day.
      await page.evaluate(() => localStorage.setItem(UniversityCooperation.storageKey, JSON.stringify({version:1,duplicates:0,rejected:0,rows:[{record:1,university:'Legacy synthetic',month:'2026-01',gpa:null,gpaBand:'',quality:false}]})));
      await page.reload({waitUntil:'domcontentloaded'}); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '1'); await open();
      assert.equal(await page.locator('#universityFrom').isDisabled(), true);
      assert.equal(await page.locator('#universityTo').isDisabled(), true);
      assert.match(await page.locator('#universityDateNote').textContent(), /önceki sürüm/i);
      assert.match(await page.locator('#universityCount').textContent(), /^1 \/ 1/);
      await importFile(payload); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '31');
      assert.equal(await page.locator('#universityFrom').isDisabled(), false);
    }
    if (process.env.UNIVERSITY_PRIVATE_XLSX && width === 1440) {
      await importFile(process.env.UNIVERSITY_PRIVATE_XLSX);
      await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('5 / 5'));
      const privateSummary = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem(UniversityCooperation.storageKey)); return {rows:d.rows.length,duplicates:d.duplicates,rejected:d.rejected,metrics:UniversityCooperation.metrics(d.rows)}; });
      assert.equal(privateSummary.rows,5); evidence.push({privateSummary});
    }
    assert.deepEqual(errors,[]); evidence.push({width,rows:31,filteredExportRows:16,overflow:widthState,errors}); await context.close();
  }
  console.log(JSON.stringify({passed:true,authentication:'test-only bypass after visible lock assertion',sourceActions:'intercepted synthetic provider; not real SharePoint coverage',evidence}));
  if (process.env.UNIVERSITY_QA_EVIDENCE) writeFileSync(`${process.env.UNIVERSITY_QA_EVIDENCE}/browser-evidence.json`,JSON.stringify(evidence,null,2));
} finally { await browser.close(); }
