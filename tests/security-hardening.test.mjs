import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read=(file)=>readFileSync(file,'utf8');
const packageJson=JSON.parse(read('package.json'));
const index=read('frontend/index.html');
const registry=read('frontend/js/v3/registry.js');
const shell=read('frontend/js/v3/shell.js');
const browserApp=read('frontend/js/v3/apps/browser/src/app.js');
const webEditorApp=read('frontend/js/v3/apps/web-editor/src/app.js');
const webEditorRunner=read('frontend/web-editor-preview/runner.js');
const productModules=[
  'frontend/js/v3/apps/analytics/src/app.js',
  'frontend/js/v3/apps/forge/src/app.js',
  'frontend/js/v3/apps/journal/src/app.js',
  'frontend/js/v3/apps/labs/src/app.js',
  'frontend/js/v3/apps/news/src/app.js'
].map(read).join('\n');
const nginx=read('infra/nginx/aizanoianalytics.com.conf.example');
const nginxProxyTargets=[...nginx.matchAll(/proxy_pass\s+([^;]+);/g)].map((match)=>match[1]);
const staticHeaders=read('infra/nginx/snippets/aizanoi-static-security-headers.conf.example');
const webEditorPreviewHeaders=read('infra/nginx/snippets/aizanoi-web-editor-preview-headers.conf.example');
const aizanoiWorldHeaders=read('infra/nginx/snippets/aizanoi-world-security-headers.conf.example');
const hrAnalyticsHeaders=read('infra/nginx/snippets/aizanoi-self-contained-dashboard-security-headers.conf.example');

const retired=/Aizanoi AI|HR AI|\/hr-analytics\/|api\.groq\.com|generativelanguage\.googleapis\.com/i;
const retiredToolFiles=[
  'frontend/js/v3/archive-store.js',
  'frontend/js/v3/apps/archive.js',
  'frontend/js/v3/apps/research.js',
  'frontend/js/v3/apps/projects.js',
  'frontend/js/v3/apps/terminal.js',
  'frontend/js/v3/apps/monitor.js'
];

test('retired AI product is absent from canonical discovery surfaces',()=>{
  for(const [name,source] of Object.entries({index,registry,shell})) assert.doesNotMatch(source,retired,`${name} still exposes retired AI product`);
  assert.equal(existsSync('frontend/js/chat.js'),false);
  assert.equal(existsSync('frontend/assets/icons/aizanoi-ai.svg'),false);
});

test('retired Workbench implementation is absent instead of merely hidden',()=>{
  for(const file of retiredToolFiles) assert.equal(existsSync(file),false,`${file} returned after Workbench retirement`);
  for(const id of ['workbench','archive','notes','data-lab','source-reader','artifact-viewer','projects','terminal','monitor']) {
    assert.doesNotMatch(registry,new RegExp(`id:['\"]${id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}['\"]`),`${id} returned to the public registry`);
  }
  assert.equal(existsSync('frontend/js/v3/apps/brand-hubs.js'),false,'retired shared brand hub returned');
  assert.doesNotMatch(productModules,/Aizanoi Workbench|Local Data Lab|Open Data Lab|Field Archive|Field Notes|Source Reader|Artifact Viewer|Field Terminal|Workspace Monitor/i,'retired tool copy returned to a product module');
});

test('shell escapes dynamic notification and command content',()=>{
  assert.match(shell,/function escapeHtml/);
  assert.match(shell,/escapeHtml\(title\)/);
  assert.match(shell,/escapeHtml\(body\)/);
  assert.match(shell,/escapeHtml\(row\.label\)/);
});

test('public runtime is fully static-first with no application reverse proxy',()=>{
  assert.match(nginx,/location = \/api\/chat[\s\S]*return 410;/);
  assert.match(nginx,/location \^~ \/api\/[\s\S]*return 404;/);
  // Only the route-scoped Kasaba Arena shared-world API may be proxied; it is a
  // loopback stdlib service under /arcade/kasaba-arena/api/ and grants nothing else.
  assert.deepEqual(nginxProxyTargets,['http://127.0.0.1:8642'],'only the route-scoped Kasaba Arena world API may be proxied after the Fly retirement');
  assert.match(nginx,/location \^~ \/arcade\/kasaba-arena\/api\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8642;/, 'the loopback API proxy must stay scoped to its own location');
  assert.doesNotMatch(nginx,/127\.0\.0\.1:3001/);
  assert.doesNotMatch(nginx,/127\.0\.0\.1:8787/);
  assert.doesNotMatch(browserApp,/proxy_pass|127\.0\.0\.1:3001/);
});

test('new shell no longer requires inline JavaScript CSP permission',()=>{
  assert.doesNotMatch(index,/<script(?![^>]*type="application\/ld\+json")(?![^>]*src=)[^>]*>/i);
  assert.match(index,/<script type="application\/ld\+json">/);
  assert.match(nginx,/include snippets\/aizanoi-static-security-headers\.conf;/);
  assert.match(staticHeaders,/script-src 'self';/);
  assert.doesNotMatch(staticHeaders,/script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(staticHeaders,/script-src[^;]*'unsafe-eval'/);
  assert.match(staticHeaders,/frame-src 'self' https:;/);
  assert.match(browserApp,/sandbox="allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-scripts"/);
  assert.doesNotMatch(browserApp,/allow-same-origin|allow-top-navigation/);
  assert.match(browserApp,/noopener,noreferrer/);
  assert.doesNotMatch(aizanoiWorldHeaders,/script-src[^;]*'unsafe-inline'/,'Aizanoi world CSP must not permit unsafe-inline scripts');
  assert.doesNotMatch(aizanoiWorldHeaders,/style-src[^;]*'unsafe-inline'/,'Aizanoi world CSP must not permit unsafe-inline styles');
  assert.match(aizanoiWorldHeaders,/script-src 'self';/,'Aizanoi world CSP uses the strict script-src policy');
  assert.match(aizanoiWorldHeaders,/style-src 'self';/,'Aizanoi world CSP uses the strict style-src policy');
  assert.match(nginx,/location \^~ \/analytics\/dashboards\/new-hr-collection\/[\s\S]*include snippets\/aizanoi-self-contained-dashboard-security-headers\.conf;/);
  assert.match(hrAnalyticsHeaders,/script-src 'self' 'unsafe-inline';/,'Self-contained New HR exports retain their route-scoped inline policy');
  assert.match(hrAnalyticsHeaders,/style-src 'self' 'unsafe-inline';/);
});

test('Web Editor executes user code only inside an opaque-origin sandbox route',()=>{
  assert.match(webEditorApp,/sandbox="allow-scripts"/);
  assert.doesNotMatch(webEditorApp,/allow-same-origin|allow-top-navigation|allow-popups|allow-forms|srcdoc/);
  assert.match(webEditorApp,/PREVIEW_ROUTE='\/web-editor-preview\/'/);
  assert.match(webEditorRunner,/window\.origin==='null'/);
  assert.match(webEditorRunner,/event\.source!==parent/);
  assert.doesNotMatch(webEditorRunner,/indexedDB|localStorage|sessionStorage/);
  assert.match(nginx,/location = \/web-editor-preview\/[\s\S]*include snippets\/aizanoi-web-editor-preview-headers\.conf;/);
  assert.match(nginx,/location \^~ \/web-editor-preview\/[\s\S]*include snippets\/aizanoi-web-editor-preview-headers\.conf;/);
  assert.match(webEditorPreviewHeaders,/script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http:/);
  assert.match(webEditorPreviewHeaders,/form-action 'none'/);
  assert.match(webEditorPreviewHeaders,/frame-ancestors 'self'/);
  assert.match(webEditorPreviewHeaders,/microphone=\(\)/);
  assert.match(webEditorPreviewHeaders,/camera=\(\)/);
});

test('QA package declares ESM explicitly instead of relying on syntax detection',()=>{
  assert.equal(packageJson.type,'module');
});

test('cache locations preserve security headers and revalidate mutable unversioned code',()=>{
  assert.equal((nginx.match(/^\s*add_header\s+Cache-Control\b/gm)||[]).length,0,'location-level Cache-Control add_header can suppress inherited security headers');
  assert.match(nginx,/location \^~ \/styles\/[\s\S]*expires -1;/);
  assert.match(nginx,/location \^~ \/js\/[\s\S]*expires -1;/);
  assert.match(nginx,/location \^~ \/web-editor-preview\/[\s\S]*expires -1;/);
  assert.match(nginx,/location \^~ \/worlds\/aizanoi-225\/[\s\S]*expires -1;/);
  assert.match(nginx,/location \^~ \/assets\/[\s\S]*expires 7d;/);
  // Unversioned arcade bundles and the generic fallback must revalidate, or browsers mix stale and new files (heuristic caching).
  assert.match(nginx,/^\s*location \^~ \/arcade\/ \{[^}]*expires -1; \}/m);
  assert.match(nginx,/^\s*location \/ \{[^}]*expires -1; \}/m);
  assert.match(staticHeaders,/X-Content-Type-Options/);
  assert.match(staticHeaders,/Content-Security-Policy/);
  assert.match(webEditorPreviewHeaders,/X-Content-Type-Options/);
  assert.match(webEditorPreviewHeaders,/Content-Security-Policy/);
  assert.match(aizanoiWorldHeaders,/X-Content-Type-Options/);
  assert.match(aizanoiWorldHeaders,/Content-Security-Policy/);
  assert.match(hrAnalyticsHeaders,/X-Content-Type-Options/);
  assert.match(hrAnalyticsHeaders,/Content-Security-Policy/);
});
