import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = 'frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/';
const api = () => { const c = {URL, Date}; vm.runInNewContext(fs.readFileSync(`${root}university.js`, 'utf8'), c); return c.UniversityCooperation; };
test('reference base supplies clearly synthetic candidates across all chart dimensions', () => {
  const U = api(); const d = U.demo;
  assert.equal(d.version, 3); assert.equal(d.rows.length, 72);
  for (const r of d.rows) {
    assert.match(r.name, /^DEMO Aday /); assert.match(r.email, /@example\.invalid$/);
    for (const k of ['university','academic','english','career','source','month','grad','func','city']) assert.ok(r[k], k);
    assert.ok(Array.isArray(r.tools)); assert.ok(Array.isArray(r.certs));
    if (r.gpa !== null) assert.equal(r.gpaBand,String(r.gpa));
  }
  assert.equal(new Set(d.rows.map(r => r.month)).size, 12);
  const monthly = [...new Set(d.rows.map(r => r.month))].map(m => d.rows.filter(r => r.month === m).length);
  assert.ok(Math.max(...monthly) > Math.min(...monthly));
  assert.equal(U.metrics(U.filter(d.rows, {yes:['internship']})).total, d.rows.filter(r => r.internship === 'Yes').length);
});
test('legacy records retain analytics without fabricating candidate identities or dates', () => {
  const U = api(); const old = {version:1, rows:[{record:4, university:'Demo Legacy',gpa:null,month:'2026-01'}]};
  const d = U.restore(old);
  assert.equal(d.rows[0].name, ''); assert.equal(d.rows[0].completedDate, undefined);
  assert.equal(d.rows[0].record, 4); assert.equal(d.rows[0].university, 'Demo Legacy');
  assert.equal(d.needsReimport, true); assert.equal(old.rows[0].name, undefined);
  assert.equal(U.restore({version:88,rows:old.rows}), null);
  assert.equal(U.filter([{university:'Demo',academic:''}],{academic:['Belirtilmemiş']}).length,1);
});
test('candidate profile URLs reject executable and non-HTTPS navigation', () => {
  const U = api();
  for (const bad of ['javascript:alert(1)','data:text/html,hi','http://example.invalid','https://user:pass@example.invalid']) assert.equal(U.profileUrl(bad), '');
  assert.equal(U.profileUrl('https://www.linkedin.com/in/demo'), 'https://www.linkedin.com/in/demo');
});
test('GPA bands crossing thresholds are never assigned from a fabricated midpoint or lower bound', () => {
  const U = api();
  assert.equal(U.gpaBucket({gpa:null,gpaBand:'2.80–3.60'}), '');
  assert.equal(U.gpaBucket({gpa:null,gpaBand:'3.00–3.49'}), '3.00–3.49');
});
