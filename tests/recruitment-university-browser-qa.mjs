import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
const html = readFileSync(`${root}index.html`, 'utf8');
const c = {};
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
    await page.goto(`${process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173'}/${root.replace('frontend/', '')}?universityqa=1`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '8');
    assert.equal(await page.locator('#internPageLock').isVisible(), true);
    // Test-only bypass after proving the gate. This is not authentication coverage.
    await page.evaluate(() => { document.getElementById('internPageLock').hidden = true; });
    await page.locator('[data-view="university-cooperation"]').click();
    assert.match(await page.locator('#universityState').textContent(), /Sentetik demo/);
    const otherBefore = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k, localStorage.getItem(k)])));
    const source = 'https://igairportaero-my.sharepoint.com/:x:/g/personal/synthetic/PRIVATE_SOURCE_SENTINEL?rtime=Exact_1';
    const sourceRequests = [];
    await context.route('https://igairportaero-my.sharepoint.com/**', async route => {
      sourceRequests.push(route.request().url());
      if (new URL(route.request().url()).searchParams.get('download') === '1') await route.fulfill({status: 200, headers: {'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="source.xlsx"'}, body: makeBook(2)});
      else await route.fulfill({status: 200, contentType: 'text/html', body: '<title>Synthetic source viewer</title>'});
    });
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), null);
    await page.locator('.university-source-settings summary').click();
    await page.locator('#universitySourceUrl').fill('https://evil.example/x'); await page.locator('#universitySourceSave').click();
    assert.equal(await page.locator('#universityLiveDownload').getAttribute('href'), null);
    assert.match(await page.locator('#universitySourceStatus').textContent(), /Geçersiz/);
    await page.locator('#universitySourceUrl').fill(source); await page.locator('#universitySourceSave').click();
    assert.deepEqual(sourceRequests, []); // Configuring does not contact the provider.
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), source);
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('rel'), 'noopener noreferrer');
    const popupPromise = context.waitForEvent('page'); await page.locator('#universityLiveOpen').click(); const popup = await popupPromise;
    await popup.waitForLoadState(); assert.equal(await popup.title(), 'Synthetic source viewer'); assert.equal(await popup.evaluate(() => window.opener), null); await popup.close();
    const sourceDownloadPromise = page.waitForEvent('download'); await page.locator('#universityLiveDownload').click(); const sourceDownload = await sourceDownloadPromise;
    const sourceBook = c.XLSX.read(readFileSync(await sourceDownload.path()), {type: 'buffer'});
    assert.equal(c.XLSX.utils.sheet_to_json(sourceBook.Sheets.Sheet1, {header: 1}).length, 3);
    assert.equal(new URL(sourceRequests.at(-1)).searchParams.get('download'), '1');
    const payload = {name: 'synthetic.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeBook(31)};
    await page.locator('#universityFileInput').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('31 / 31'));
    assert.match(await page.locator('#universityState').textContent(), /Yerel Excel verisi/);
    assert.equal(await page.locator('#universityTable tr').count(), 25);
    assert.equal(await page.locator('#universityTable img').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem(UniversityCooperation.storageKey).includes('PRIVATE_SENTINEL')), false);
    await page.locator('#universityNext').click(); assert.equal(await page.locator('#universityTable tr').count(), 6);
    await page.locator('.university-filters summary').click();
    await page.locator('[data-university-filter="university"]').selectOption(['Synthetic A']);
    assert.match(await page.locator('#universityCount').textContent(), /^16 \/ 31/);
    assert.equal(await page.locator('#universityKpis h3').first().textContent(), '16');
    await page.locator('#universitySearch').fill('NO_MATCH'); assert.equal(await page.locator('#universityEmpty').isVisible(), true);
    await page.locator('#universityClear').click(); assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    const downloadPromise = page.waitForEvent('download'); await page.locator('#universityExport').click(); const download = await downloadPromise;
    const exported = c.XLSX.read(readFileSync(await download.path()), {type: 'buffer'});
    const exportedRows = c.XLSX.utils.sheet_to_json(exported.Sheets[exported.SheetNames[0]], {header: 1});
    assert.equal(exportedRows.length, 32); assert.ok(!JSON.stringify(exportedRows).includes('PRIVATE_SENTINEL'));
    assert.ok(!Object.values(exported.Sheets[exported.SheetNames[0]]).some(v => v?.f));
    await page.locator('#universityFileInput').setInputFiles(payload); await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('31 / 31'));
    await page.locator('#universityFileInput').setInputFiles({ ...payload, name: 'invalid.xlsx', buffer: makeBook(1, true) });
    await page.waitForFunction(() => document.getElementById('universityImportResult').textContent.includes('❌'));
    assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    if (width === 1440) {
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) { if (key === UniversityCooperation.storageKey) throw new DOMException('Quota', 'QuotaExceededError'); return original.call(this, key, value); };
      });
      await page.locator('#universityFileInput').setInputFiles({...payload, name: 'replacement.xlsx', buffer: makeBook(2)});
      await page.waitForFunction(() => document.getElementById('universityImportResult').textContent.includes('kaydedilemedi'));
      assert.match(await page.locator('#universityCount').textContent(), /^31 \/ 31/);
    }
    await page.reload({waitUntil: 'domcontentloaded'}); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '31');
    await page.evaluate(() => { document.getElementById('internPageLock').hidden = true; }); await page.locator('[data-view="university-cooperation"]').click();
    const widthState = await page.evaluate(() => ({scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth})); assert.ok(widthState.scroll <= widthState.client + 1, JSON.stringify(widthState));
    await page.locator('#universityPanel').evaluate(async el => { await Promise.all(el.getAnimations({subtree: true}).map(a => a.finished.catch(() => {}))); });
    await page.addScriptTag({path: 'node_modules/axe-core/axe.min.js'});
    const violations = await page.evaluate(async () => (await axe.run(document.getElementById('universityPanel'), {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa']}})).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => ({id: v.id, nodes: v.nodes.map(n => ({target: n.target, summary: n.failureSummary}))})));
    assert.deepEqual(violations, []);
    if (process.env.UNIVERSITY_QA_EVIDENCE) await page.screenshot({path: `${process.env.UNIVERSITY_QA_EVIDENCE}/university-${width}.png`, fullPage: true});
    page.once('dialog', d => d.accept()); await page.locator('#universityReset').click(); assert.match(await page.locator('#universityState').textContent(), /Sentetik demo/);
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), source);
    await page.locator('.university-source-settings summary').click();
    await page.locator('#universitySourceUrl').fill(''); await page.locator('#universitySourceSave').click();
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), null);
    const otherAfter = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k, localStorage.getItem(k)])));
    assert.deepEqual(otherAfter, otherBefore);
    if (width === 1440) {
      await page.locator('#universitySourceUrl').fill(source); await page.locator('#universitySourceSave').click();
      const portableDownload = page.waitForEvent('download'); await page.locator('#downloadPortableHtmlButton').click();
      const file = await portableDownload; const bytes = readFileSync(await file.path(), 'utf8');
      assert.ok(!bytes.includes('PRIVATE_SOURCE_SENTINEL'));
      assert.ok(!bytes.includes('<script src="university.js"></script>'));
      const portablePath = `${await file.path()}.html`; writeFileSync(portablePath, bytes);
      const portable = await context.newPage(); portable.on('pageerror', e => console.error(`portable: ${e.message}`)); await portable.goto(`file://${portablePath}`);
      await portable.waitForFunction(() => document.getElementById('universityBadge')?.textContent === '8');
      assert.equal(await portable.locator('[data-view="university-cooperation"]').count(), 1); await portable.close(); unlinkSync(portablePath);
    }
    if (process.env.UNIVERSITY_PRIVATE_XLSX && width === 1440) {
      await page.locator('#universityFileInput').setInputFiles(process.env.UNIVERSITY_PRIVATE_XLSX);
      await page.waitForFunction(() => document.getElementById('universityCount').textContent.startsWith('5 / 5'));
      const privateSummary = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem(UniversityCooperation.storageKey)); return {rows: d.rows.length, duplicates: d.duplicates, rejected: d.rejected, metrics: UniversityCooperation.metrics(d.rows)}; });
      assert.equal(privateSummary.rows, 5); evidence.push({privateSummary});
    }
    assert.deepEqual(errors, []); evidence.push({width, rows: 31, exportRows: 31, overflow: widthState, errors}); await context.close();
  }
  console.log(JSON.stringify({passed: true, authentication: 'test-only bypass after visible lock assertion', evidence}));
  if (process.env.UNIVERSITY_QA_EVIDENCE) writeFileSync(`${process.env.UNIVERSITY_QA_EVIDENCE}/browser-evidence.json`, JSON.stringify(evidence, null, 2));
} finally { await browser.close(); }
