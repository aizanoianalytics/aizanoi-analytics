// Guards the raw club-football dataset: unchanged since it was imported, licensed,
// credited, free of third-party ratings, and never published through frontend/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const RAW = 'analytics/football/data/raw/';
const source = JSON.parse(readFileSync('analytics/football/data/source.json', 'utf8'));

for (const [name, expected] of Object.entries(source.files)) {
  test(`${name} matches the recorded bytes and shape`, () => {
    const bytes = readFileSync(RAW + name);
    assert.equal(bytes.length, expected.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256);
    const text = bytes.toString('latin1');
    const rows = text.split('\n').filter(Boolean).length - 1;
    assert.equal(rows, expected.rows);
    assert.equal(text.slice(0, text.indexOf('\n')).split(',').length, expected.columns);
  });
}

test('the compiler licence, citation and both data origins stay recorded', () => {
  const licence = readFileSync(`${RAW}LICENSE-club-football-match-data.txt`, 'utf8');
  assert.match(licence, /MIT License/);
  assert.match(licence, /Copyright \(c\) 2025 xgabora/);
  assert.match(source.commit, /^[0-9a-f]{40}$/);
  assert.match(source.citation, /Gábor/);
  assert.deepEqual(source.origins.map((origin) => origin.name), ['Football-Data.co.uk']);
  assert.match(source.origins[0].terms, /not for commercial use/);
});

test('no third-party rating is kept in the raw data', () => {
  const header = readFileSync(`${RAW}Matches.csv`, 'latin1').split('\n', 1)[0].split(',');
  assert.deepEqual(header.filter((name) => /elo|form/i.test(name)), []);
  assert.equal(existsSync(`${RAW}EloRatings.csv`), false);
});

test('raw football CSV files stay outside the published frontend tree', () => {
  assert.equal(existsSync('frontend/analytics/football/data/raw'), false);
});
