import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const repo = process.cwd();
const read = (rel) => readFileSync(path.join(repo, rel), 'utf8');
const bytes = (rel) => readFileSync(path.join(repo, rel));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const inventory = JSON.parse(read('docs/kasaba-arena-import.json'));
const gameDir = 'frontend/arcade/kasaba-arena';

test('every imported byte matches the recorded import inventory', () => {
  assert.equal(inventory.archive.sha256, '421cd20ca07289720faed9387799b6b245a28d8bc0a8f0d8042973c4bb4a6be1');
  assert.equal(inventory.route, '/arcade/kasaba-arena/');
  for (const entry of inventory.files) {
    const rel = `${gameDir}/${entry.path}`;
    assert.ok(existsSync(path.join(repo, rel)), `missing imported file ${rel}`);
    assert.equal(sha256(bytes(rel)), entry.sha256, `${rel} does not match the inventory hash`);
  }
  // Supplier manifest hashes recorded before LF normalization.
  assert.equal(inventory.files.find((f) => f.path === 'kb-view.wasm').sha256, '072629bbe7d3ba3b9f23de79244a019e4d06e6d3e3f05596c8b4c8b64d43684a');
  assert.equal(inventory.files.find((f) => f.path === 'mq.js').sourceSha256, '26d10fb183d5f08bda8289c88572396e41e7ce1c69a4d9987ab80a12568ac386');
  assert.equal(inventory.files.find((f) => f.path === 'mq.js').sha256, sha256(bytes(`${gameDir}/mq.js`)));
});

test('the route folder holds exactly the five supplied runtime files plus the notice and router', () => {
  const entries = readdirSync(path.join(repo, gameDir)).sort();
  assert.deepEqual(entries, ['NOTICE.txt', 'index.html', 'index.md', 'kb-view.wasm', 'mq.js', 'player.css', 'player.js']);
  assert.ok(bytes(`${gameDir}/kb-view.wasm`).subarray(0, 4).equals(Buffer.from([0x00, 0x61, 0x73, 0x6d])), 'kb-view.wasm must be a WebAssembly module');
  assert.doesNotMatch(read(`${gameDir}/NOTICE.txt`), /\r/, 'imported text files use LF line endings');
  assert.doesNotMatch(read(`${gameDir}/mq.js`), /\r/, 'imported vendor script uses LF line endings');
  assert.match(read(`${gameDir}/NOTICE.txt`), /^THIRD-PARTY SOFTWARE NOTICES/);
  assert.match(read(`${gameDir}/NOTICE.txt`), /quad-rand 0\.2\.3 \(MIT per Cargo manifest\)/);
});

test('the standalone shell loads external scripts only and never inlines code or style', () => {
  const html = read(`${gameDir}/index.html`);
  assert.match(html, /<html lang="tr">/);
  assert.match(html, /<link rel="stylesheet" href="player\.css">/);
  assert.match(html, /<script src="mq\.js"><\/script>\s*<script src="player\.js"><\/script>/);
  assert.equal((html.match(/<script\b/g) || []).length, 2, 'only the two external scripts');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline script block');
  assert.doesNotMatch(html, /\sstyle=|javascript:\)/, 'no inline style attribute or javascript: url');
  assert.match(html, /<canvas id="glcanvas"/);
  assert.match(html, /<div id="status" role="status" aria-live="polite">/);
  assert.doesNotMatch(html, /https?:\/\//, 'no external reference in the shipped shell');
});

test('the route-scoped CSP is the only place WebAssembly compilation is allowed', () => {
  const snippet = read('infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example');
  const policy = snippet.match(/Content-Security-Policy "([^"]+)"/)[1];
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(policy, /connect-src 'self'(?:;|$)/);
  assert.match(policy, /style-src 'self'/);
  assert.match(policy, /img-src 'self' data:/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /base-uri 'self'/);
  assert.match(policy, /frame-ancestors 'self'/);
  assert.doesNotMatch(snippet, /'unsafe-eval'|'unsafe-inline'/, 'unsafe-eval/unsafe-inline must never be granted');
  for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy', 'Strict-Transport-Security']) {
    assert.match(snippet, new RegExp(`add_header ${header} `), `route snippet must repeat ${header} because location add_header stops inheritance`);
  }
  // The site-wide policy must stay strict: no route-wide wasm compilation.
  for (const file of ['infra/nginx/snippets/aizanoi-static-security-headers.conf.example', 'infra/nginx/snippets/aizanoi-world-security-headers.conf.example', 'infra/nginx/snippets/aizanoi-dungeon-markets-security-headers.conf.example']) {
    assert.doesNotMatch(read(file), /wasm-unsafe-eval/, `${file} must not gain wasm compilation`);
  }
});

test('nginx example and CI fixture scope the policy to the route and keep MIME/cache behavior', () => {
  const example = read('infra/nginx/aizanoianalytics.com.conf.example');
  assert.match(example, /location = \/arcade\/kasaba-arena \{ return 301 \/arcade\/kasaba-arena\/; \}/);
  const block = example.match(/location \^~ \/arcade\/kasaba-arena\/ \{[^\n]*\}/);
  assert.ok(block, 'example nginx config must own a kasaba-arena location');
  assert.match(block[0], /include snippets\/aizanoi-kasaba-arena-security-headers\.conf;/);
  assert.match(block[0], /try_files \$uri \$uri\/ =404;/);
  assert.match(block[0], /expires -1;/, 'the unversioned cabinet must revalidate');
  assert.match(example, /gzip_types [^;]*application\/wasm[^;]*;/, 'the 4.4 MB wasm binary must be compressed');

  const fixture = read('scripts/ci/with-production-nginx.sh');
  const fixtureBlock = fixture.match(/location \^~ \/arcade\/kasaba-arena\/ \{[\s\S]*?\n {4}\}/);
  assert.ok(fixtureBlock, 'CI nginx fixture must mirror the route scope');
  assert.match(fixtureBlock[0], /aizanoi-kasaba-arena-security-headers\.conf\.example/);
  assert.match(fixture, /location = \/arcade\/kasaba-arena \{ return 301 \/arcade\/kasaba-arena\/; \}/);
});

test('the arcade catalog advertises the cabinet and the sitemap carries the route', () => {
  const landing = read('frontend/arcade/index.html');
  assert.match(landing, /<h2>Kasaba Arena<\/h2>/);
  assert.match(landing, /href="\/arcade\/kasaba-arena\/"/);
  assert.match(landing, /href="\/\?app=kasaba-arena"/);
  assert.match(landing, /Seventeen experiences that run locally in your browser/);
  for (const meta of landing.match(/<meta (?:property="og:description"|name="twitter:description"|name="description") content="[^"]*"/g)) {
    assert.match(meta, /[Ss]eventeen/, meta);
  }
  assert.match(read('frontend/sitemap.xml'), /<loc>https:\/\/aizanoianalytics\.com\/arcade\/kasaba-arena\/<\/loc>/);
  assert.match(read('scripts/news/build-news.mjs'), /\['\/arcade\/kasaba-arena\/', '2026-12-15'\]/, 'the sitemap generator must own the route');
  assert.match(read('frontend/arcade/index.md'), /\[Kasaba Arena\]\(kasaba-arena\/index\.md\)/);
});

test('the import record documents the license gap instead of inventing a license text', () => {
  assert.equal(inventory.licenseCheck.thirdPartyPackages, 50);
  assert.ok(inventory.licenseCheck.missingLicenseFilesInSupplierNotice.includes('quad-rand 0.2.3'));
  assert.match(inventory.licenseCheck.verified, /crates\.io/);
  const doc = read('docs/KASABA_ARENA_IMPORT.md');
  assert.match(doc, /quad-rand/);
  assert.match(doc, /no license text exists upstream for quad-rand/i);
  assert.match(doc, /CRLF/);
  assert.match(doc, /does not claim a production deployment/);
  assert.match(read('docs/index.md'), /\[KASABA_ARENA_IMPORT\.md\]\(KASABA_ARENA_IMPORT\.md\)/);
});
