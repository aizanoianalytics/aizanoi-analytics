import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8');
const sw = read('frontend/service-worker.js');
const release = read('frontend/release.js');
const index = read('frontend/index.html');
const nginx = read('infra/nginx/aizanoianalytics.com.conf.example');
// The only permitted reverse proxy: the loopback Kasaba Arena shared-world API,
// scoped to its own route. Every historical proxy target stays forbidden.
const allowedProxyTargets = ['http://127.0.0.1:8642'];
const nginxProxyTargets = [...nginx.matchAll(/proxy_pass\s+([^;]+);/g)].map((match) => match[1]);
const nginxStaticHeaders = read('infra/nginx/snippets/aizanoi-static-security-headers.conf.example');
const architecture = read('ARCHITECTURE.md');

const retiredToolFiles = [
  'frontend/js/v3/archive-store.js',
  'frontend/js/v3/apps/archive.js',
  'frontend/js/v3/apps/research.js',
  'frontend/js/v3/apps/projects.js',
  'frontend/js/v3/apps/terminal.js',
  'frontend/js/v3/apps/monitor.js'
];

function releaseMetadata() {
  const version = release.match(/VERSION:\s*'([^']+)'/)?.[1];
  const cache = release.match(/CACHE:\s*'([^']+)'/)?.[1];
  assert.ok(version, 'release VERSION missing');
  assert.ok(cache, 'release CACHE missing');
  return { version, cache };
}

test('Aizanoi public runtime is static-first and static-only', () => {
  assert.equal(existsSync('backend'), false, 'backend directory must remain removed');
  assert.equal(existsSync('infra/systemd/aizanoi-backend.service.example'), false, 'obsolete backend systemd unit returned');
  assert.deepEqual(nginxProxyTargets, allowedProxyTargets, 'only the route-scoped Kasaba Arena world API may be proxied; the retired Fly service must not return');
  assert.doesNotMatch(nginx, /127\.0\.0\.1:3001/);
  assert.doesNotMatch(nginx, /127\.0\.0\.1:8787/);
  assert.doesNotMatch(nginx, /telemetry-1/);
  assert.doesNotMatch(index, /\/api\/(?:chat|health|terminal)/);
  assert.doesNotMatch(architecture, /generic Node backend/i);
});

test('retired Workbench runtime files remain removed', () => {
  for (const file of retiredToolFiles) assert.equal(existsSync(file), false, `${file} must remain retired`);
});

test('service worker never handles API routes', () => {
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
  assert.doesNotMatch(sw, /\/api\/chat|\/api\/health|\/api\/terminal\/exec/);
});

test('service worker core precache includes the adaptive shell and remains complete-or-fail', () => {
  const { version, cache } = releaseMetadata();
  assert.equal(cache, `aizanoi-os-shell-v${version}`);
  assert.match(sw, /const CACHE\s*=\s*self\.AIZANOI_RELEASE\.CACHE/);
  assert.match(sw, /cache:'reload'/);
  assert.match(sw, /if\s*\(!response\.ok\)\s*throw new Error/);
  assert.match(sw, /self\.addEventListener\('install',\s*\(event\)\s*=>\s*event\.waitUntil\(precacheShell\(\)\.then\(\(\)\s*=>\s*self\.skipWaiting\(\)\)\)\)/);
  const precache = sw.match(/const PRECACHE\s*=\s*\[([\s\S]*?)\];/)?.[1] || '';
  assert.match(precache, /\/js\/v3\/shell\.js/);
  assert.match(precache, /\/js\/v3\/aizanoi-os\.js/);
  assert.match(precache, /\/js\/v3\/brand-platform\.js/);
  assert.match(precache, /\/js\/v3\/module-registry\.generated\.js/);
  assert.match(precache, /\/styles\/device-shell\.css/);
  assert.match(precache, /\/news\/index\.json/);
  // The default (Morning) wallpaper the shell actually paints is available offline after install.
  assert.match(precache, /\/assets\/wallpapers\/aizanoi-morning-1920\.avif/);
  assert.match(precache, /\/assets\/wallpapers\/aizanoi-morning-portrait-828\.avif/);
  assert.doesNotMatch(precache, /\/styles\/apps\.css|\/js\/v3\/archive-store\.js|\/js\/v3\/apps\//, 'lazy app assets must not be pulled during service-worker install');
});

test('mutable static requests are network-first with cache fallback for offline use', () => {
  // Executed in service-worker-storage.test.mjs; this keeps the order visible: network, then the stored copy.
  assert.match(sw, /async function networkFirstStatic\(request,event\)\{[^}]*response=await fetch\(request\);\}catch\(error\)\{const cached=await \(await caches\.open\(CACHE\)\)\.match\(request\);if\(cached\)return cached;throw error;\}/);
  assert.match(sw, /if\(response\.status===200&&isCacheable\(request\)\)storeBeside\(event,cacheStatic\(request,response\.clone\(\)\)\);return response;/);
  assert.match(sw, /event\.respondWith\(networkFirstStatic\(request,event\)\)/);
});

test('nginx fails closed for historical API paths', () => {
  assert.match(nginx, /location = \/api\/chat[\s\S]*return 410;/);
  assert.match(nginx, /location \^~ \/api\/[\s\S]*return 404;/);
  assert.deepEqual(nginxProxyTargets, allowedProxyTargets);
  assert.doesNotMatch(nginx, /127\.0\.0\.1:3001/);
  assert.doesNotMatch(nginx, /location\s+\^~\s+\/api\/api\/[\s\S]*?proxy_pass/, 'historical /api/ paths must never be proxied');
});

test('static delivery baseline enables compression, manifest MIME and hardened script policy', () => {
  assert.match(nginx, /gzip on;/);
  assert.match(nginx, /application\/manifest\+json/);
  assert.match(nginx, /location = \/\.well-known\/security\.txt/);
  assert.match(nginxStaticHeaders, /script-src 'self';/);
  assert.doesNotMatch(nginxStaticHeaders, /script-src[^;]*unsafe-inline/);
});
