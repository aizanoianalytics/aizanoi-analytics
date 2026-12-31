import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// Bursa City came in as a packed release and is developed here since then. These
// checks cover the serving and discovery contract around the folder; the rules of
// play have tests of their own in tests/bursa-city-*.test.mjs.
const ROUTE = 'frontend/arcade/bursa-city';
const read = (file) => readFileSync(file, 'utf8');
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );

test('the packed route ships its document, share image, icon, docs and credits', () => {
  for (const name of ['index.html', 'index.md', 'share.jpg', 'icon.svg', 'data/credits.json', 'js/main.js']) {
    assert.ok(existsSync(path.join(ROUTE, name)), `${name} must be part of the route`);
  }
  const credits = JSON.parse(read(path.join(ROUTE, 'data/credits.json')));
  const groups = Array.isArray(credits) ? credits : credits.groups ?? [];
  const entries = groups.flatMap((group) => group.items ?? []);
  assert.ok(groups.length >= 5 && entries.length >= 20, 'the credits list must name every source and licence it ships');
  assert.ok(entries.every((item) => item.name && item.licence && item.by), 'every credit entry names source, author and licence');
  assert.equal(existsSync(path.join(ROUTE, 'SHA256SUMS')), false, 'the supplier manifest is not a public asset');
});

test('the route document boots from one same-origin module with no inline script, style or remote origin', () => {
  const html = read(path.join(ROUTE, 'index.html'));
  assert.doesNotMatch(html, /style="/, 'the site CSP forbids inline style attributes');
  assert.doesNotMatch(html, /\son[a-z]+="/, 'the site CSP forbids inline event handlers');
  // Read the script tags by position: a hand-rolled HTML regex is a poor filter,
  // and the contract here is the single module boot plus an empty body.
  const lower = html.toLowerCase();
  const opens = [];
  for (let at = lower.indexOf('<script'); at !== -1; at = lower.indexOf('<script', at + 1)) opens.push(at);
  assert.equal(opens.length, 1, 'the page must boot from exactly one script');
  const openEnd = html.indexOf('>', opens[0]);
  const openTag = html.slice(opens[0], openEnd + 1);
  assert.match(openTag, /type="module"/);
  assert.match(openTag, /src="js\/main\.js"/);
  const close = lower.indexOf('</script', openEnd);
  assert.ok(close > openEnd, 'the script tag must be closed');
  assert.equal(html.slice(openEnd + 1, close).trim(), '', 'no inline script body');
  const origins = [...html.matchAll(/https?:\/\/[^"'` )]+/g)].map((m) => m[0]).filter((url) => !url.startsWith('https://aizanoianalytics.com/'));
  assert.deepEqual(origins, [], 'the page must not reference another origin');
  for (const file of files(path.join(ROUTE, 'js')).filter((name) => !name.includes(`${path.sep}vendor${path.sep}`))) {
    const body = read(file);
    const remote = [...body.matchAll(/https?:\/\/[^"'`\s)]+/g)].map((m) => m[0]).filter((url) => !url.startsWith('http://www.w3.org/'));
    assert.deepEqual(remote, [], `${file} must not reach another origin`);
    assert.doesNotMatch(body, /\bWebAssembly\b|\beval\s*\(/, `${file} must run without wasm or eval under the shared arcade CSP`);
  }
});

test('the game stays out of the site cache, the sitemap, the news generator and the publish allowlist', () => {
  assert.match(read('frontend/service-worker.js'), /!pathname\.startsWith\('\/arcade\/bursa-city\/'\)/);
  assert.match(read('frontend/sitemap.xml'), /<loc>https:\/\/aizanoianalytics\.com\/arcade\/bursa-city\/<\/loc>/);
  assert.match(read('scripts/news/build-news.mjs'), /\['\/arcade\/bursa-city\/', '2026-12-30'\]/);
  assert.match(read('tests/audit/security-publish-boundary.test.mjs'), /\\\/js\\\/v3\\\/apps\\\/bursa-city\\\/manifest\\\.json\$/);
});

test('the arcade catalog and the desktop reach the game through both launch surfaces', () => {
  const landing = read('frontend/arcade/index.html');
  assert.match(landing, /<h2>Bursa City<\/h2>/);
  assert.match(landing, /href="\/arcade\/bursa-city\/"/);
  assert.match(landing, /href="\/\?app=bursa-city"/);
  assert.ok(statSync('frontend/arcade/pictures/bursa-city.webp').size > 10000, 'the card image must be a real capture');
  assert.match(landing, /src="\/arcade\/pictures\/bursa-city\.webp"/);
});

test('the reference Nginx config serves the packed tables without re-encoding them', () => {
  const config = read('infra/nginx/aizanoianalytics.com.conf.example');
  assert.match(config, /location \^~ \/arcade\/bursa-city\/ \{/);
  assert.match(config, /location ~ \\\.bin\$ \{ gzip off; default_type application\/octet-stream; \}/);
  assert.doesNotMatch(config.slice(config.indexOf('location ^~ /arcade/bursa-city/'), config.indexOf('location ^~ /arcade/bursa-city/') + 400), /add_header|wasm-unsafe-eval/, 'the route must inherit the shared arcade headers');
});
