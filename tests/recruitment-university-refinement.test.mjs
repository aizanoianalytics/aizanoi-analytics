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
  assert.match(panel, /data-go-view="import"/);
  assert.doesNotMatch(html, /bindImportDropzone\("#universityDropzone"/);
  assert.match(html, /UniversityCooperation\.matches\(workbook\)/);
  assert.match(html, /UniversityCooperation\.load\(detected.workbook\)/);
});
test('shared filter toolbar vocabulary and responsive elevated surfaces', () => {
  assert.match(html, /class="filter-bar university-filters"/);
  assert.doesNotMatch(html.slice(html.indexOf('id="universityPanel"'), html.indexOf('<!-- GLOBAL FILTER BAR')), /<select multiple/);
  assert.match(js, /multi-filter-trigger/); assert.match(js, /multi-filter-option/);
  assert.match(js, /Tümünü Seç/); assert.match(js, /Vazgeç/); assert.match(js, /Uygula/);
  assert.match(css, /--university-shadow/); assert.match(css, /box-shadow: var\(--university-shadow\)/);
  assert.match(css, /max-width: 600px/);
  assert.doesNotMatch(css, /--t-text|--t-border/);
  assert.match(css, /var\(--t-ink/);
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
