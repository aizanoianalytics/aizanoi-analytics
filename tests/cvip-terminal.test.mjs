import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const routeDir = path.join(root, 'frontend/arcade/cvip-terminal');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const walk = (dir) => readdirSync(dir, { withFileTypes:true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
});

function inventory() {
  const file = 'docs/cvip-terminal-import.json';
  assert.ok(existsSync(path.join(root, file)), 'the import must carry a machine-readable byte inventory');
  return JSON.parse(read(file));
}

test('the standalone digital twin route is a locked, same-origin production build', () => {
  assert.ok(existsSync(path.join(routeDir, 'index.html')), 'standalone route document is missing');
  const html = read('frontend/arcade/cvip-terminal/index.html');
  assert.match(html, /<title>C-VIP Terminal/);
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, 'route must not use inline scripts');
  assert.doesNotMatch(html, /https?:\/\//i, 'the route document must not load off-origin resources');
  assert.doesNotMatch(html, /\/src\//, 'development source paths must not ship');

  const record = inventory();
  assert.equal(record.source.repository, 'https://github.com/edasudekartall/terminal_projesi');
  assert.equal(record.source.commit, '7ca6b9423213d2d2705fa07ce7a4da54223e117b');
  assert.match(record.releasePermission, /owner/i);
  assert.match(record.licenseStatus, /no license metadata/i);
  const listed = new Map(record.files.map((file) => [file.path, file]));
  const actual = walk(routeDir).filter((file) => path.basename(file) !== 'index.md')
    .map((file) => path.relative(root, file).replaceAll(path.sep, '/')).sort();
  assert.deepEqual(actual, [...listed.keys()].sort(), 'the import inventory must cover every shipped runtime file and no extras');
  let totalBytes = 0;
  for (const [file, entry] of listed) {
    const bytes = readFileSync(path.join(root, file));
    assert.equal(bytes.length, entry.bytes, `${file} byte count changed`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, `${file} SHA-256 changed`);
    totalBytes += bytes.length;
  }
  assert.equal(totalBytes, record.totalBytes, 'inventory total must equal shipped bytes');

  const lockConfig = read('frontend/arcade/cvip-terminal/lock-config.js');
  const appAssets = [...listed.keys()].filter((file) => /\.(?:js|css|html)$/i.test(file));
  const shipped = appAssets.map((file) => read(file)).join('\n');
  assert.match(lockConfig, /CVIP_TERMINAL_PASSWORD_SHA256 = ''/, 'the release tree must not contain a verifier digest');
  assert.doesNotMatch(shipped, /CVIP_TERMINAL_PASSWORD_SHA256\s*=\s*["'][0-9a-f]{64}["']/i, 'the lock digest must be supplied only by the protected Nginx alias');
});

test('the route carries its own narrowly-scoped WebAssembly and Basic Auth policy', () => {
  const nginx = read('infra/nginx/aizanoianalytics.com.conf.example');
  const lockLocation = nginx.match(/location = \/arcade\/cvip-terminal\/lock-config\.js \{([^}]+)\}/)?.[1];
  assert.ok(lockLocation, 'the private digest needs an exact-match location');
  assert.match(lockLocation, /auth_basic_user_file \/etc\/nginx\/\.htpasswd-aizanoi-cvip-terminal;/);
  assert.match(lockLocation, /alias \/etc\/nginx\/\.cvip-terminal-lock-config\.js;/);
  assert.match(lockLocation, /include snippets\/aizanoi-cvip-terminal-security-headers\.conf;/);
  const block = nginx.match(/location \^~ \/arcade\/cvip-terminal\/ \{([^}]+)\}/)?.[1];
  assert.ok(block, 'the route needs a dedicated Nginx location');
  assert.match(block, /auth_basic_user_file \/etc\/nginx\/\.htpasswd-aizanoi-cvip-terminal;/);
  assert.match(block, /include snippets\/aizanoi-cvip-terminal-security-headers\.conf;/);
  assert.match(block, /try_files \$uri \$uri\/ =404;/);
  assert.match(nginx, /location = \/arcade\/cvip-terminal \{ return 301 \/arcade\/cvip-terminal\/; \}/);
  const policy = read('infra/nginx/snippets/aizanoi-cvip-terminal-security-headers.conf.example');
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-eval'/);
  assert.match(policy, /connect-src 'self' blob:/);
  assert.match(policy, /worker-src 'self'/);
  assert.match(policy, /X-Robots-Tag.*noindex/i);
  assert.doesNotMatch(read('infra/nginx/snippets/aizanoi-static-security-headers.conf.example'), /wasm-unsafe-eval/);

  const rendered = execFileSync('bash', ['scripts/ci/with-production-nginx.sh', '--print-config', '4399'], { encoding:'utf8' });
  assert.match(rendered, /auth_basic_user_file \/tmp\/aizanoi-production-4399-terminal\.htpasswd;/, 'the CI Nginx fixture must substitute a private test htpasswd file');
  assert.match(rendered, /alias \/tmp\/aizanoi-production-4399-terminal-lock-config\.js;/, 'the CI Nginx fixture must provide a private test lock config');
});

test('the arcade landing and public route index expose the locked terminal without indexing its contents', () => {
  const arcade = read('frontend/arcade/index.html');
  assert.match(arcade, /<h2>C-VIP Terminal<\/h2>/);
  assert.match(arcade, /href="\/arcade\/cvip-terminal\/"/);
  assert.match(arcade, /href="\/\?app=cvip-terminal"/);
  assert.match(read('frontend/arcade/index.md'), /\[C-VIP Terminal\]\(cvip-terminal\/index\.md\)/);
  const doc = read('docs/CVIP_TERMINAL_IMPORT.md');
  assert.match(doc, /7ca6b9423213d2d2705fa07ce7a4da54223e117b/);
  assert.match(doc, /password.*not.*stored/i);
  assert.match(read('docs/index.md'), /\[CVIP_TERMINAL_IMPORT\.md\]\(CVIP_TERMINAL_IMPORT\.md\)/);
});
