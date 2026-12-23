import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
const source = 'https://igairportaero-my.sharepoint.com/:x:/g/personal/eda_kartal_igairport_aero/IQDDb-V3-VWGSJENDiUuE7PpAXJUIUEYcfDrPxpZv-leGEU?e=FJz5vj';
const js = fs.readFileSync(`${root}university.js`, 'utf8');
const html = fs.readFileSync(`${root}index.html`, 'utf8');
const css = fs.readFileSync(`${root}university.css`, 'utf8');
const c = {URL}; vm.runInNewContext(js, c); const U = c.UniversityCooperation;
test('authorized source is fixed, token intact and requires no local setup', () => {
  assert.equal(U.sourceUrl, source);
  assert.equal(U.sourceLinks(U.sourceUrl).open, source);
  assert.equal(U.sourceLinks(U.sourceUrl).download, `${source}&download=1`);
  assert.doesNotMatch(js, /sourceStorageKey|universitySourceSave|universitySourceUrl/);
});
test('university has no upload or source setup; central importer remains schema-routed', () => {
  const panel = html.slice(html.indexOf('id="universityPanel"'), html.indexOf('<!-- GLOBAL FILTER BAR'));
  assert.doesNotMatch(panel, /type="file"|dropzone|universitySourceUrl|universitySourceSave|universityFileInput/);
  assert.doesNotMatch(js, /data-uc-file|arrayBuffer\(/);
  assert.match(panel, /data-go-view="import"/);
  assert.doesNotMatch(html, /bindImportDropzone\("#universityDropzone"/);
  assert.match(html, /UniversityCooperation\.matches\(workbook\)/);
  assert.match(html, /UniversityCooperation\.load\(detected.workbook\)/);
});
test('owner reference sidebar, charts and candidate surfaces are isolated and responsive', () => {
  for (const token of ['Genel Bakış','Hızlı kriterler','Kaynak dosya','universityQuick','universityBody','universityMigration']) assert.ok(html.includes(token), token);
  for (const token of ['Başvuru akışı','Akademik durum','GPA dağılımı','Mezuniyet yılı','İngilizce sertifikaları','Araç ve sistemler','İkamet şehri','Başvuran adaylar']) assert.ok(js.includes(token), token);
  assert.match(html, /id="universityFilterFold"/);
  assert.match(css, /--uc-shadow/); assert.match(css, /box-shadow: var\(--uc-shadow\)/);
  assert.match(css, /max-width: 600px/); assert.match(css, /var\(--t-ink/);
  assert.doesNotMatch(css, /:root|^body\s*\{|^\.uc/m);
  assert.doesNotMatch(js, /documentElement\.(?:setAttribute|removeAttribute)/);
});
test('combined selections, search and inclusive date range share one subset', () => {
  const rows = [
    {university:'A', academic:'Student', completedDate:'2026-01-03', department:'Engineering'},
    {university:'B', academic:'Student', completedDate:'2026-01-04', department:'Engineering'},
    {university:'A', academic:'Graduate', completedDate:'2026-01-05', department:'Finance'}
  ];
  assert.equal(U.filter(rows, {university:['A','B'], academic:['Student'], q:'engineering', from:'2026-01-04', to:'2026-01-04'}).length, 1);
  assert.equal(U.filter(rows, {university:[]}).length, 0);
  assert.equal(U.filter(rows, {}).length, 3);
});
