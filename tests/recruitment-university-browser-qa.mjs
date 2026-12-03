import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, unlinkSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
const html = readFileSync(`${root}index.html`, 'utf8');
const c = {URL};
const start = html.indexOf('var XLSX={};function make_xlsx_lib');
vm.runInNewContext(html.slice(start, html.indexOf('</script>', start)), c);
vm.runInNewContext(readFileSync(`${root}university.js`, 'utf8'), c);
const makeBook = (count, bad = false) => {
  const rows = Array.from({length: count}, (_, i) => { const r = Array(37).fill('');
    r[0] = i + 1; r[1] = '2026-01-03'; r[2] = '2026-01-04'; r[6] = 'SYNTHETIC'; r[7] = `Candidate ${String(i + 1).padStart(3,'0')}`;
    r[8] = '+000000000'; r[9] = `demo-${i + 1}@example.invalid`; r[10] = i ? 'https://www.linkedin.com/in/synthetic' : 'javascript:alert(1)';
    r[12] = i % 2 ? 'Demo City A' : 'Demo City B'; r[13] = i % 2 ? 'Synthetic B' : 'Synthetic A'; r[16] = '<img src=x onerror=alert(1)>';
    r[18] = 'Student'; r[19] = i % 2 ? '3.00–3.49' : '3.75'; r[20] = '2027-06-30'; r[21] = 'B2'; r[22] = i % 2 ? 'No' : 'IELTS; TOEFL';
    r[26] = i % 2 ? 'No' : 'Yes'; r[28] = 'Microsoft Excel; Python'; r[29] = 'Synthetic Function'; r[30] = 'Yes'; r[34] = '=HYPERLINK("bad")'; r[35] = 'Yes'; r[36] = 'Yes'; return r; });
  const b = c.XLSX.utils.book_new(); c.XLSX.utils.book_append_sheet(b, c.XLSX.utils.aoa_to_sheet([bad ? ['wrong'] : c.UniversityCooperation.headers, ...rows]), 'Sheet1');
  return Buffer.from(c.XLSX.write(b, {type: 'buffer', bookType: 'xlsx'}));
};
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined});
const evidence = []; const dir = process.env.UNIVERSITY_QA_EVIDENCE;
if (dir) mkdirSync(dir, {recursive:true});
const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
try {
  for (const width of [1440, 768, 390, 320]) {
    const context = await browser.newContext({viewport:{width,height:1000},isMobile:width<600,hasTouch:width<600});
    const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const sourceRequests = [];
    await context.route('https://igairportaero-my.sharepoint.com/**', async route => {
      sourceRequests.push(route.request().url());
      if (new URL(route.request().url()).searchParams.get('download') === '1') await route.fulfill({status:200,headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="source.xlsx"'},body:makeBook(2)});
      else await route.fulfill({status:200,contentType:'text/html',body:'<title>Synthetic source viewer</title>'});
    });
    const open = async () => { await page.evaluate(() => { document.getElementById('internPageLock').hidden = true; }); await page.locator('[data-view="university-cooperation"]').click(); };
    const importFile = async payload => { await page.locator('#universityPanel [data-go-view="import"]').click(); await page.locator('#unifiedExcelInput').setInputFiles(payload); };
    const count = async n => { await page.waitForFunction(n => document.getElementById('universityNavCount').textContent === String(n), n); assert.equal(await page.locator('.uc-kpi strong').first().textContent(), String(n)); };
    const clear = async () => { await page.locator('#universityClear').click(); };
    await page.goto(`${base}/${root.replace('frontend/','')}?universityqa=reference`, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '72');
    assert.equal(await page.locator('#internPageLock').isVisible(), true);
    const lock = await page.evaluate(() => { const el = document.getElementById('internPageLock'); const s = getComputedStyle(el); const r = el.getBoundingClientRect();return {position:s.position,width:r.width,height:r.height,z:s.zIndex}; });
    assert.equal(lock.position,'fixed'); assert.ok(lock.width >= width); assert.ok(lock.height >= 1000);
    await open(); await count(72); assert.match(await page.locator('#universityState').textContent(), /Sentetik demo/);
    if (width === 1440) {
      await page.setViewportSize({width:768,height:1000});
      await page.waitForFunction(() => !document.getElementById('universityFilterFold').open,null,{timeout:5000});
      await page.setViewportSize({width:1440,height:1000});
      await page.waitForFunction(() => document.getElementById('universityFilterFold').open,null,{timeout:5000});
      assert.equal(await page.locator('#universityQuick button').first().isVisible(),true);
      assert.equal(await page.locator('#universityFilterFields button').first().isVisible(),true);
    }
    const otherBefore = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k,localStorage.getItem(k)])));
    assert.equal(await page.locator('#universityPanel input[type=file]').count(),0); assert.equal(await page.locator('#globalFilterBar').isVisible(),false); assert.deepEqual(sourceRequests,[]);
    const source = c.UniversityCooperation.sourceUrl;
    assert.equal(await page.locator('#universityLiveOpen').getAttribute('href'), source);
    assert.equal(await page.locator('#universityLiveDownload').getAttribute('href'), `${source}&download=1`);
    const popupPromise = context.waitForEvent('page'); await page.locator('#universityLiveOpen').click(); const popup = await popupPromise;
    await popup.waitForLoadState(); assert.equal(await popup.title(),'Synthetic source viewer'); assert.equal(await popup.evaluate(() => window.opener),null); await popup.close();
    const sourcePromise = page.waitForEvent('download'); await page.locator('#universityLiveDownload').click();
    const sourceBook = c.XLSX.read(readFileSync(await (await sourcePromise).path()),{type:'buffer'}); assert.equal(c.XLSX.utils.sheet_to_json(sourceBook.Sheets.Sheet1,{header:1}).length,3);
    assert.equal(new URL(sourceRequests.at(-1)).searchParams.get('e'),'FJz5vj');
    // Every sidebar dimension/quick criterion and chart-linked filtering uses the same subset.
    if (width <= 900) { assert.equal(await page.locator('#universityFilterFold').getAttribute('open'),null); await page.locator('#universityFilterFold summary').click(); }
    const fields = ['source','month','university','academic','english','career','certs','func'];
    for (const key of fields) {
      const selector = `#universityFilterFields [data-uc-k="${key}"]`; const value = await page.locator(selector).first().getAttribute('data-uc-v');
      const expected = await page.evaluate(({key,value}) => UniversityCooperation.filter(UniversityCooperation.demo.rows,{[key]:[value]}).length,{key,value});
      await page.locator(selector).first().click(); await count(expected); assert.equal(await page.locator('.uc-fpill').count(),1); await clear(); await count(72);
    }
    for (const key of ['internship','certification','secondLanguage','travel','relocation','exchange','leadership','contactConsent']) {
      const expected = await page.evaluate(key => UniversityCooperation.filter(UniversityCooperation.demo.rows,{yes:[key]}).length,key);
      await page.locator(`#universityQuick [data-uc-v="${key}"]`).click(); await count(expected); await clear();
    }
    for (const selector of ['.uc-pt','.uc-rank button','.uc-leg button','.uc-col','.uc-bars button','.uc-func button','.uc-rings button','.uc-src button']) {
      const target = page.locator(selector).first(); const key = await target.getAttribute('data-uc-k'); const value = await target.getAttribute('data-uc-v');
      const expected = await page.evaluate(({key,value}) => UniversityCooperation.filter(UniversityCooperation.demo.rows,{[key]:[value]}).length,{key,value});
      await target.click(); await count(expected); await clear();
    }
    // Candidate keyboard detail, focus containment, close and restoration.
    const opener = page.locator('#ucCandRows .uc-open').first(); await opener.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.uc-modal').count(),1); assert.equal(await page.locator('.uc-dgrp').count(),6);
    if (dir) await page.screenshot({path:`${dir}/university-detail-${width}.png`,fullPage:false});
    await page.keyboard.press('Shift+Tab'); assert.equal(await page.locator('.uc-modal').evaluate(el => el.contains(document.activeElement)),true);
    await page.keyboard.press('Tab'); assert.equal(await page.locator('.uc-x').evaluate(el => el === document.activeElement),true);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.uc-modal').count(),0); assert.equal(await opener.evaluate(el => el === document.activeElement),true);
    assert.equal(await page.locator('#ucCandRows tr').count(),25); await page.locator('#ucCandMoreBtn').click(); assert.equal(await page.locator('#ucCandRows tr').count(),50);
    await page.locator('#ucCandMoreBtn').click(); assert.equal(await page.locator('#ucCandRows tr').count(),72);
    await page.locator('#ucCandSort').selectOption('name'); assert.match(await page.locator('#ucCandRows tr').first().textContent(), /DEMO Aday 001/);
    const payload = {name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:makeBook(31)};
    await importFile(payload); await count(31); assert.equal(await page.locator('#ucCandRows tr').count(),25);
    assert.match(await page.locator('#universityState').textContent(), /Form verisi/);
    assert.equal(await page.locator('#ucCandRows img').count(),0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem(UniversityCooperation.storageKey)).rows[0].name),'SYNTHETIC Candidate 001');
    await page.locator('#ucCandMoreBtn').click(); assert.equal(await page.locator('#ucCandRows tr').count(),31);
    await page.locator('#universityFilterFields [data-uc-k="university"][data-uc-v="Synthetic A"]').click(); await count(16);
    assert.equal(await page.locator('.uc-kpi strong').nth(1).textContent(),'1');
    assert.equal(await page.locator('.uc-kpi strong').nth(2).textContent(),'%100'); assert.equal(await page.locator('.uc-kpi strong').nth(3).textContent(),'%100');
    assert.match(await page.locator('.uc-donut').textContent(),/16/);
    assert.equal(await page.locator('.uc-gauge').getAttribute('aria-label'),'GPA 3.00 ve üzeri %100');
    await page.locator('#ucCandQ').fill('Candidate 001'); assert.match(await page.locator('#ucCandCount').textContent(),/^1 aday/);
    const downloadPromise = page.waitForEvent('download'); await page.locator('#universityExport').click();
    const exported = c.XLSX.read(readFileSync(await (await downloadPromise).path()),{type:'buffer'});const sheet = exported.Sheets[exported.SheetNames[0]];
    const exportedRows = c.XLSX.utils.sheet_to_json(sheet,{header:1}); assert.equal(exportedRows.length,2); assert.ok(JSON.stringify(exportedRows).includes('SYNTHETIC Candidate 001')); assert.ok(!Object.values(sheet).some(v => v?.f));
    await page.locator('#ucCandQ').fill('NO_MATCH'); assert.match(await page.locator('#ucCandRows').textContent(),/Aramaya uyan aday yok/); await clear(); await count(31);
    await page.locator('[data-view="intern-recruitment"]').click(); await page.locator('[data-view="university-cooperation"]').click(); await count(31);
    await importFile(payload); await count(31);
    await importFile({...payload,name:'invalid.xlsx',buffer:makeBook(1,true)}); await page.waitForFunction(() => document.getElementById('unifiedImportResult').textContent.includes('❌'));
    await page.locator('[data-view="university-cooperation"]').click(); await count(31);
    if (width === 1440) {
      await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(key,value) { if (key === UniversityCooperation.storageKey) throw new DOMException('Quota','QuotaExceededError'); return original.call(this,key,value); }; });
      await importFile({...payload,name:'replacement.xlsx',buffer:makeBook(2)}); await page.waitForFunction(() => document.getElementById('unifiedImportResult').textContent.includes('kaydedilemedi'));
      await page.locator('[data-view="university-cooperation"]').click(); await count(31);
    }
    await page.reload({waitUntil:'domcontentloaded'}); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '31'); await open(); await count(31);
    page.once('dialog',d => d.dismiss()); await page.locator('#universityReset').click(); await count(31);
    page.once('dialog',d => d.accept()); await page.locator('#universityReset').click(); await count(72);
    assert.equal(await page.evaluate(() => localStorage.getItem(UniversityCooperation.storageKey)),null);
    const otherAfter = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k !== UniversityCooperation.storageKey).map(k => [k,localStorage.getItem(k)]))); assert.deepEqual(otherAfter,otherBefore);
    // Synthetic-only screenshots; themes use the existing shared selector, never an added root override.
    await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'});
    for (const theme of ['indigo','momentum','night','tb-theme','forest','forest-light']) {
      await page.locator(`[data-theme-set="${theme}"]`).click();
      await page.evaluate(() => window.scrollTo(0,0));
      await page.locator('#universityPanel').evaluate(async el => { await Promise.all(el.getAnimations({subtree:true}).map(a => a.finished.catch(() => {}))); });
      const geometry = await page.evaluate(() => ({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,shadow:getComputedStyle(document.querySelector('.uc-card')).boxShadow,gradient:getComputedStyle(document.querySelector('.uc-donut')).backgroundImage}));
      assert.ok(geometry.scroll <= geometry.width+1,JSON.stringify({width,theme,geometry})); assert.notEqual(geometry.gradient,'none');
      if (width < 600) {
        const overlaps = await page.evaluate(() => { const rs = [...document.querySelectorAll('.uc-xl span')].filter(el => getComputedStyle(el).display !== 'none').map(el => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); }); return rs.slice(1).filter((r,i) => r.left < rs[i].right).length; });
        assert.equal(overlaps,0,'visible month labels must not overlap');
      }
      if (dir) await page.screenshot({path:`${dir}/university-${width}-${theme}.png`,fullPage:true});
      const violations = await page.evaluate(async () => (await axe.run(document.getElementById('universityPanel'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}})).violations.filter(v => ['serious','critical'].includes(v.impact)).map(v => ({id:v.id,nodes:v.nodes.map(n => n.target)})));
      assert.deepEqual(violations,[],`${width} ${theme}`);
    }
    if (width === 1440) {
      const portablePromise = page.waitForEvent('download'); await page.locator('#downloadPortableHtmlButton').click(); const portableFile = await portablePromise;
      const bytes = readFileSync(await portableFile.path(),'utf8'); assert.ok(!bytes.includes('<script src="university.js"></script>')); assert.ok(bytes.includes(source)); assert.ok(!bytes.includes('SYNTHETIC Candidate 001'));
      const portablePath = `${await portableFile.path()}.html`; writeFileSync(portablePath,bytes);
      const portableContext = await browser.newContext(); const portable = await portableContext.newPage(); await portable.goto(`file://${portablePath}`); await portable.waitForFunction(() => document.getElementById('universityBadge')?.textContent === '72');
      await portable.evaluate(() => { document.getElementById('internPageLock').hidden = true; }); await portable.locator('[data-view="university-cooperation"]').click();
      for (const theme of ['indigo','momentum','night','tb-theme','forest','forest-light']) {
        await portable.locator(`[data-theme-set="${theme}"]`).click();
        assert.equal(await portable.locator('.uc-kpi strong').first().textContent(),'72');
        assert.equal(await portable.evaluate(() => document.documentElement.getAttribute('data-theme')),theme === 'indigo' ? null : theme);
      }
      await portableContext.close(); unlinkSync(portablePath);
      await page.evaluate(() => localStorage.setItem(UniversityCooperation.storageKey,JSON.stringify({version:1,duplicates:0,rejected:0,rows:[{record:1,university:'Legacy synthetic',month:'2026-01',gpa:null,gpaBand:'',quality:false}]})));
      await page.reload({waitUntil:'domcontentloaded'}); await page.waitForFunction(() => document.getElementById('universityBadge').textContent === '1'); await open(); await count(1);
      assert.equal(await page.locator('#universityMigration').isVisible(),true); assert.match(await page.locator('#ucCandRows').textContent(),/Ad bilgisi saklanmadı/);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem(UniversityCooperation.storageKey)).rows[0].completedDate),undefined);
      await importFile(payload); await count(31); assert.equal(await page.locator('#universityMigration').isVisible(),false);
      if (process.env.UNIVERSITY_PRIVATE_XLSX) {
        await importFile(process.env.UNIVERSITY_PRIVATE_XLSX);
        await page.waitForFunction(() => document.getElementById('universityState').textContent.startsWith('Form verisi'));
        const summary = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem(UniversityCooperation.storageKey)); return {rows:d.rows.length,duplicates:d.duplicates,rejected:d.rejected}; });
        assert.equal(summary.rows,Number(process.env.UNIVERSITY_PRIVATE_ROWS || 6)); evidence.push({privateSummary:summary});
      }
    }
    assert.deepEqual(errors,[]); evidence.push({width,syntheticBase:72,imported:31,filtered:16,searchedExport:1,filterDimensions:8,quickCriteria:8,chartActions:8,themes:6,errors});
    if (dir) writeFileSync(`${dir}/browser-evidence.json`,JSON.stringify(evidence,null,2)); await context.close();
  }
  console.log(JSON.stringify({passed:true,authentication:'test-only bypass after visible lock coverage; not authenticated HTTPS',sourceActions:'intercepted synthetic provider; not real SharePoint coverage',evidence}));
} finally { await browser.close(); }
