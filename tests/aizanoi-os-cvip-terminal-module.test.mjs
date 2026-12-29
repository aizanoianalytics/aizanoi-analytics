import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { APPS } from '../frontend/js/v3/registry.js';

const root = new URL('../frontend/js/v3/apps/cvip-terminal/', import.meta.url);
const text = (path) => readFileSync(new URL(path, root), 'utf8');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('C-VIP Terminal registers as a separate desktop app with a dedicated icon', () => {
  const manifest = JSON.parse(text('manifest.json'));
  assert.deepEqual(manifest, { manifestVersion: 1, id: 'cvip-terminal', type: 'desktop-app', entry: './src/index.js', enabledByDefault: true, requires: [], provides: ['desktop-app'] });
  const app = APPS.find((item) => item.id === 'cvip-terminal');
  assert.ok(app, 'registry must expose the C-VIP Terminal app');
  assert.equal(app.label, 'C-VIP Terminal');
  assert.equal(app.short, 'Terminal');
  assert.equal(app.group, 'explore');
  assert.equal(app.module, '/js/v3/apps/cvip-terminal/src/index.js');
  assert.equal(app.icon, '/assets/app-icons/aizanoi-cvip-terminal.svg');
  assert.match(read('../frontend/js/v3/brand-platform.js'), /'leylek-yolu','cvip-terminal','recycle-bin'/);
  assert.match(read('../frontend/js/v3/main.js'), /'cvip-terminal':Object\.freeze\(\{width:1080,height:720,migrateWidth:1120,migrateHeight:780\}\)/);
  assert.match(read('../frontend/assets/app-icons/aizanoi-cvip-terminal.svg'), /<svg[^>]*viewBox="0 0 64 64"/);
});

test('the in-shell surface frames the protected standalone route with no delegated capabilities', () => {
  const src = text('src/index.js');
  assert.match(src, /const ROUTE = '\/arcade\/cvip-terminal\/';/);
  assert.match(src, /createElement\('iframe'\)/);
  assert.match(src, /frame\.src = ROUTE;/);
  assert.doesNotMatch(src, /\.allow\s*=|allowfullscreen/, 'the module must not delegate browser capabilities');
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin may be referenced');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'no HTML string injection into shell markup');
  assert.doesNotMatch(src, /\.style\.|cssText|setAttribute\('style'/, 'CSP forbids inline style attributes');
  assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|fetch\(/, 'the wrapper must not own app data or network requests');
  assert.match(src, /container\.replaceChildren\(\)/);
  assert.match(src, /return \(\) => \{[\s\S]*releaseStyles\(\);[\s\S]*frame\.src = 'about:blank';[\s\S]*root\.remove\(\);/);
  assert.match(src, /link\.href = ROUTE;/);
});

test('the module stylesheet is same-origin and the Arcade links to both launch surfaces', () => {
  const css = text('src/app.css');
  assert.match(css, /\.ct-app\{/);
  assert.match(css, /\.ct-app-frame\{[^}]*min-height:0/);
  assert.doesNotMatch(css, /url\(|@import|https?:/);
  const landing = read('../frontend/arcade/index.html');
  assert.match(landing, /href="\/arcade\/cvip-terminal\/"/);
  assert.match(landing, /href="\/\?app=cvip-terminal"/);
  assert.ok(existsSync(new URL('../frontend/assets/app-icons/aizanoi-cvip-terminal.svg', import.meta.url)));
});
