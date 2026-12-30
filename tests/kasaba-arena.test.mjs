import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';

const repo = process.cwd();
const read = (rel) => readFileSync(path.join(repo, rel), 'utf8');
const bytes = (rel) => readFileSync(path.join(repo, rel));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const inventory = JSON.parse(read('docs/kasaba-arena-import.json'));
const gameDir = 'frontend/arcade/kasaba-arena';

test('every imported byte matches the recorded import inventory', () => {
  assert.equal(inventory.package.sha256, '6f446575bc77853c4be4162ebbf97817c32d79036bff13532123435e507fe309');
  assert.equal(inventory.route, '/arcade/kasaba-arena/');
  for (const entry of inventory.files) {
    const rel = `${gameDir}/${entry.path}`;
    assert.ok(existsSync(path.join(repo, rel)), `missing imported file ${rel}`);
    assert.equal(sha256(bytes(rel)), entry.sha256, `${rel} does not match the inventory hash`);
  }
  // Supplier manifest hashes recorded before LF normalization.
  assert.equal(inventory.files.find((f) => f.path === 'kb-view.wasm').sha256, 'b85558ad821f248174ebc25c87fb50a58a52ec93faddf7516104424b5d70a0c7');
  assert.equal(inventory.files.find((f) => f.path === 'mq.js').sourceSha256, '26d10fb183d5f08bda8289c88572396e41e7ce1c69a4d9987ab80a12568ac386');
  assert.equal(inventory.files.find((f) => f.path === 'player.js').sourceSha256, '54880faded29603ff2c2597bd2c1f6199bd677643edf8d566568479f207238ac');
});

test('the route folder holds exactly the five supplied runtime files plus the notice and router', () => {
  const entries = readdirSync(path.join(repo, gameDir)).sort();
  assert.deepEqual(entries, ['NOTICE.txt', 'index.html', 'index.md', 'kb-view.wasm', 'mq.js', 'player.css', 'player.js']);
  assert.ok(bytes(`${gameDir}/kb-view.wasm`).subarray(0, 4).equals(Buffer.from([0x00, 0x61, 0x73, 0x6d])), 'kb-view.wasm must be a WebAssembly module');
  assert.doesNotMatch(read(`${gameDir}/NOTICE.txt`), /\r/, 'imported text files use LF line endings');
  assert.doesNotMatch(read(`${gameDir}/mq.js`), /\r/, 'imported vendor script uses LF line endings');
  assert.doesNotMatch(read(`${gameDir}/player.js`), /\r/, 'imported player script uses LF line endings');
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

test('the shared-world admin surface and its same-origin API calls stay in the shipped shell', () => {
  const html = read(`${gameDir}/index.html`);
  const js = read(`${gameDir}/player.js`);
  assert.match(html, /<dialog id="admin"/);
  assert.match(html, /id="admin-login-form"/);
  assert.match(html, /id="admin-open"[^>]*>Yönetim</);
  assert.equal((html.match(/data-preset=/g) || []).length, 7, 'seven weather presets');
  assert.match(html, /<button type="button" data-code="Space" disabled/, 'the shared world does not pause');
  for (const endpoint of ['./api/state', './api/admin/login', './api/admin/commands']) {
    assert.ok(js.includes(endpoint), `player.js must call ${endpoint}`);
  }
  assert.match(js, /X-Kasaba-Admin/);
  assert.match(js, /DecompressionStream/, 'the gzip checkpoint is decompressed with the standard stream API');
  assert.doesNotMatch(js, /https?:\/\//, 'the client talks only to its own origin');
  assert.doesNotMatch(js, /eval\(|new Function|innerHTML\s*=/, 'no dynamic code or HTML injection');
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
  assert.doesNotMatch(policy, /wss?:/, 'the shared-world client needs no WebSocket permission');
  for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy', 'Strict-Transport-Security']) {
    assert.match(snippet, new RegExp(`add_header ${header} `), `route snippet must repeat ${header} because location add_header stops inheritance`);
  }
  // The site-wide policy must stay strict: no route-wide wasm compilation.
  for (const file of ['infra/nginx/snippets/aizanoi-static-security-headers.conf.example', 'infra/nginx/snippets/aizanoi-world-security-headers.conf.example', 'infra/nginx/snippets/aizanoi-dungeon-markets-security-headers.conf.example']) {
    assert.doesNotMatch(read(file), /wasm-unsafe-eval/, `${file} must not gain wasm compilation`);
  }
});

// The CI server is generated from the example; look at what it really runs.
const renderedFixture = () => execFileSync('bash', ['scripts/ci/with-production-nginx.sh', '--print-config', '4174'], { cwd: repo, encoding: 'utf8' });

test('nginx example and CI fixture scope the policy to the route, proxy its API and keep MIME/cache behavior', () => {
  const example = read('infra/nginx/aizanoianalytics.com.conf.example');
  assert.match(example, /location = \/arcade\/kasaba-arena \{ return 301 \/arcade\/kasaba-arena\/; \}/);
  const block = example.match(/location \^~ \/arcade\/kasaba-arena\/ \{[^\n]*\}/);
  assert.ok(block, 'example nginx config must own a kasaba-arena location');
  assert.match(block[0], /include snippets\/aizanoi-kasaba-arena-security-headers\.conf;/);
  assert.match(block[0], /try_files \$uri \$uri\/ =404;/);
  assert.match(block[0], /expires -1;/, 'the unversioned cabinet must revalidate');
  assert.match(example, /gzip_types [^;]*application\/wasm[^;]*;/, 'the wasm binary must be compressed');

  for (const [name, source] of [['example', example], ['ci fixture', renderedFixture()]]) {
    const api = source.match(/location \^~ \/arcade\/kasaba-arena\/api\/ \{[\s\S]*?\n {4}\}/);
    assert.ok(api, `${name} must proxy the shared-world API`);
    assert.match(api[0], /proxy_pass http:\/\/127\.0\.0\.1:8642;/, `${name}: proxy_pass must carry no trailing URI so the full path passes through`);
    assert.doesNotMatch(api[0], /proxy_pass http:\/\/127\.0\.0\.1:8642\//, `${name}: a trailing slash would rewrite the API path`);
    assert.match(api[0], /client_max_body_size 16k;/, `${name}: admin requests stay tiny`);
  }
  const fixture = renderedFixture();
  const fixtureBlock = fixture.match(/location \^~ \/arcade\/kasaba-arena\/ \{[^\n]*\}/);
  assert.ok(fixtureBlock, 'CI nginx fixture must mirror the route scope');
  assert.match(fixtureBlock[0], /aizanoi-kasaba-arena-security-headers\.conf\.example/);
  assert.match(fixture, /location = \/arcade\/kasaba-arena \{ return 301 \/arcade\/kasaba-arena\/; \}/);
});

test('the server-side source ships in the repository while the runner binary stays out of git', () => {
  const svc = 'services/kasaba';
  for (const rel of ['Cargo.toml', 'Cargo.lock', 'README.md', 'crates/kb-run/src/main.rs', 'crates/kb-core/src/admin.rs', 'ops/kasaba/service.py', 'ops/kasaba/systemd/kasaba-world.service', 'ops/kasaba/systemd/kasaba-api.service']) {
    assert.ok(existsSync(path.join(repo, svc, rel)), `missing ${svc}/${rel}`);
  }
  assert.equal(existsSync(path.join(repo, svc, 'bin')), false, 'no build artifact directory in git');
  assert.equal(existsSync(path.join(repo, 'frontend/arcade/kasaba-arena/bin')), false, 'never publish the runner under the web root');
  const service = read(`${svc}/ops/kasaba/service.py`);
  assert.match(service, /127\.0\.0\.1/, 'the API binds loopback only');
  assert.match(service, /hash-password/, 'the password is hashed from stdin, never from an argument');
  assert.match(read(`${svc}/Cargo.toml`), /kb-run/);
  const doc = read('docs/KASABA_ARENA_V2.md');
  for (const needle of ['/srv/kasaba/world', '/etc/kasaba/admin.pass', '/etc/kasaba/admin.token', 'ed3b32a4e8c1fc859cce7ed6fa62135da0572f3c9b09551d42b357edc82da1c6', 'proxy_pass http://127.0.0.1:8642;']) {
    assert.ok(doc.includes(needle), `v2 import record must document ${needle}`);
  }
  assert.match(read('docs/index.md'), /\[KASABA_ARENA_V2\.md\]\(KASABA_ARENA_V2\.md\)/);
});

test('the arcade catalog advertises the cabinet and the sitemap carries the route', () => {
  const landing = read('frontend/arcade/index.html');
  assert.match(landing, /<h2>Kasaba Arena<\/h2>/);
  assert.match(landing, /href="\/arcade\/kasaba-arena\/"/);
  assert.match(landing, /href="\/\?app=kasaba-arena"/);
  assert.match(landing, /Twenty-one games and experiences that open straight in your browser/);
  for (const meta of landing.match(/<meta (?:property="og:description"|name="twitter:description"|name="description") content="[^"]*"/g)) {
    assert.match(meta, /[Tt]wenty-one/, meta);
  }
  assert.match(read('frontend/sitemap.xml'), /<loc>https:\/\/aizanoianalytics\.com\/arcade\/kasaba-arena\/<\/loc>/);
  assert.match(read('scripts/news/build-news.mjs'), /\['\/arcade\/kasaba-arena\/', '\d{4}-\d{2}-\d{2}'\]/, 'the sitemap generator must own the route');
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
