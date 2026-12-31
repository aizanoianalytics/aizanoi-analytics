import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { festive } from '../frontend/arcade/bursa-city/js/data/festive.js';
import { NOOKS } from '../frontend/arcade/bursa-city/js/data/nooks.js';

globalThis.location ??= { search: '' };
const { MURALS, split } = await import('../frontend/arcade/bursa-city/js/world/murals.js');

const day = (s) => festive(new Date(`${s}T12:00:00Z`));

test('the avenues are dressed by the calendar and bare on ordinary days', () => {
  for (const d of ['2026-12-10', '2026-12-31', '2027-01-01', '2027-01-08']) assert.equal(day(d), 'lights', d);
  for (const d of ['2027-04-23', '2027-05-19', '2027-08-30', '2027-10-29']) assert.equal(day(d), 'flags', d);
  for (const d of ['2026-12-09', '2027-01-09', '2027-03-15', '2027-07-01', '2027-11-10']) assert.equal(day(d), null, d);
});

test('every corner to find has a builder, its own id and stands apart from the others', () => {
  const src = ['nooks', 'sights'].map((f) => readFileSync(new URL(`../frontend/arcade/bursa-city/js/world/${f}.js`, import.meta.url), 'utf8')).join('\n');
  assert.equal(new Set(NOOKS.map((n) => n.id)).size, NOOKS.length);
  for (const n of NOOKS) assert.match(src, new RegExp(`^  ${n.kind}(\\(|:|,)|q\\.kind === '${n.kind}'`, 'm'), n.kind);
  for (const a of NOOKS) for (const b of NOOKS) if (a !== b) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 60, `${a.id} and ${b.id}`);
});

test('the painted walls have a name each, and long park names go on two lines', () => {
  assert.ok(MURALS.length >= 6);
  assert.equal(new Set(MURALS.map((m) => m.name)).size, MURALS.length);
  assert.deepEqual(split('Müzik Parkı'), ['Müzik Parkı']);
  const two = split('Şehit Üsteğmen Mehmet Parkı');
  assert.equal(two.join(' '), 'Şehit Üsteğmen Mehmet Parkı');
  assert.equal(two.length, 2);
});
