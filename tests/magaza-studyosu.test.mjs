import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repo = process.cwd();
const read = (rel) => readFileSync(path.join(repo, rel), 'utf8');
const gameDir = 'frontend/arcade/magaza-studyosu';

test('Mağaza Stüdyosu ships the studio shell, engine, ui and calibration data', () => {
  assert.ok(existsSync(path.join(repo, `${gameDir}/index.html`)), 'index.html must exist');
  assert.ok(existsSync(path.join(repo, `${gameDir}/index.md`)), 'route router must exist');
  for (const rel of ['engine/sim.js', 'engine/config.js', 'engine/takvim.js', 'engine/bordro.js', 'engine/insan.js', 'engine/rng.js', 'engine/yerlesim.js', 'ui/app.js', 'ui/cizim.js', 'ui/paneller.js', 'ui/grafik.js', 'ui/admin.js', 'ui/lab.js', 'ui/stil.css', 'data/kalibrasyon.js', 'data/kalibrasyon.json']) {
    assert.ok(existsSync(path.join(repo, gameDir, rel)), `missing ${rel}`);
  }
  const entries = readdirSync(path.join(repo, gameDir)).sort();
  assert.ok(entries.includes('index.html') && entries.includes('engine') && entries.includes('ui') && entries.includes('data'));
  assert.ok(!entries.includes('SHA256SUMS'), 'the supplier manifest is not published');
});

test('the studio shell stays a single-page module app with no remote reference', () => {
  const html = read(`${gameDir}/index.html`);
  assert.match(html, /<script type="module" src="ui\/app\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="ui\/stil\.css">/);
  assert.equal((html.match(/<script\b/g) || []).length, 1, 'only the one external module script');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline script block');
  assert.doesNotMatch(html, /https?:\/\//, 'no external reference in the shipped shell');
  for (const file of ['engine/sim.js', 'ui/app.js', 'data/kalibrasyon.js']) {
    assert.doesNotMatch(read(`${gameDir}/${file}`), /https?:\/\//, `${file} must stay same-origin`);
  }
});

test('the route-scoped snippet keeps scripts self-only and never widens the site policy', () => {
  const snippet = read('infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example');
  const policy = snippet.match(/Content-Security-Policy "([^"]+)"/)[1];
  assert.match(policy, /script-src 'self'(?:;|$)/);
  assert.match(policy, /style-src 'self' 'unsafe-inline'/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /base-uri 'self'/);
  assert.doesNotMatch(snippet, /'unsafe-eval'|wasm-unsafe-eval/, 'no wasm/eval permission on this route');
  assert.doesNotMatch(policy, /connect-src [^;]*\*/);
  for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy', 'Strict-Transport-Security']) {
    assert.match(snippet, new RegExp(`add_header ${header} `), `snippet must repeat ${header}`);
  }
  const example = read('infra/nginx/aizanoianalytics.com.conf.example');
  assert.match(example, /location = \/arcade\/magaza-studyosu \{ return 301 \/arcade\/magaza-studyosu\/; \}/);
  const block = example.match(/location \^~ \/arcade\/magaza-studyosu\/ \{[^\n]*\}/);
  assert.ok(block, 'example config must own the studio location');
  assert.match(block[0], /include snippets\/aizanoi-magaza-studyosu-security-headers\.conf;/);
  assert.match(block[0], /try_files \$uri \$uri\/ =404;/);
  assert.match(execFileSync('bash', ['scripts/ci/with-production-nginx.sh', '--print-config', '4174'], { encoding: 'utf8' }), /aizanoi-magaza-studyosu-security-headers\.conf\.example/);
});

test('the arcade catalog, sitemap and docs advertise the studio', () => {
  const landing = read('frontend/arcade/index.html');
  assert.match(landing, /<h2>Mağaza Stüdyosu<\/h2>/);
  assert.match(landing, /href="\/arcade\/magaza-studyosu\/"/);
  assert.match(landing, /Nineteen games and experiences that open straight in your browser/);
  assert.match(read('frontend/arcade/index.md'), /\[Mağaza Stüdyosu\]\(magaza-studyosu\/index\.md\)/);
  assert.match(read('frontend/sitemap.xml'), /<loc>https:\/\/aizanoianalytics\.com\/arcade\/magaza-studyosu\/<\/loc>/);
  assert.match(read('scripts/news/build-news.mjs'), /\['\/arcade\/magaza-studyosu\/', '\d{4}-\d{2}-\d{2}'\]/);
  assert.match(read('docs/index.md'), /\[MAGAZA_STUDYOSU_IMPORT\.md\]\(MAGAZA_STUDYOSU_IMPORT\.md\)/);
});
