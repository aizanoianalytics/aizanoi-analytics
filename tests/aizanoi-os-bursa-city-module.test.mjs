import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { APPS } from '../frontend/js/v3/registry.js';

const root = new URL('../frontend/js/v3/apps/bursa-city/', import.meta.url);
const text = (path) => readFileSync(new URL(path, root), 'utf8');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Bursa City registers as a separate desktop app with a dedicated icon', () => {
  const manifest = JSON.parse(text('manifest.json'));
  assert.deepEqual(manifest, { manifestVersion: 1, id: 'bursa-city', type: 'desktop-app', entry: './src/index.js', enabledByDefault: true, requires: [], provides: ['desktop-app'] });
  const app = APPS.find((item) => item.id === 'bursa-city');
  assert.ok(app, 'registry must expose the Bursa City app');
  assert.equal(app.label, 'Bursa City');
  assert.equal(app.short, 'Bursa City');
  assert.equal(app.group, 'explore');
  assert.equal(app.module, '/js/v3/apps/bursa-city/src/index.js');
  assert.equal(app.icon, '/assets/app-icons/aizanoi-bursa-city.svg');
  assert.match(read('../frontend/js/v3/brand-platform.js'), /'football-centre','bursa-city','leylek-yolu'/);
  assert.match(read('../frontend/js/v3/main.js'), /'bursa-city':Object\.freeze\(\{width:1180,height:760,migrateWidth:1240,migrateHeight:860\}\)/);
  const icon = read('../frontend/assets/app-icons/aizanoi-bursa-city.svg');
  assert.match(icon, /<svg[^>]*viewBox="0 0 64 64"/);
  assert.match(icon, /role="img"/);
  assert.match(icon, /aria-label="Bursa City"/);
});

test('the in-shell surface frames the standalone route and delegates only media capabilities', () => {
  const src = text('src/index.js');
  assert.match(src, /const ROUTE = '\/arcade\/bursa-city\/';/);
  assert.match(src, /createElement\('iframe'\)/);
  assert.match(src, /frame\.src = ROUTE;/);
  assert.match(src, /frame\.allow = 'autoplay; fullscreen; gamepad';/);
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin may be referenced');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'no HTML string injection into shell markup');
  assert.doesNotMatch(src, /\.style\.|cssText|setAttribute\('style'/, 'CSP forbids inline style attributes');
  assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|fetch\(/, 'the wrapper must not own app data or network requests');
  assert.doesNotMatch(src, /from '.*arcade\/bursa-city/, 'the wrapper must not import standalone game code');
  assert.match(src, /container\.replaceChildren\(\)/);
  assert.match(src, /return \(\) => \{[\s\S]*releaseStyles\(\);[\s\S]*frame\.src = 'about:blank';[\s\S]*root\.remove\(\);/);
});

test('the module stylesheet is same-origin and the Arcade links to both launch surfaces', () => {
  const css = text('src/app.css');
  assert.match(css, /\.bc-app\s*\{/);
  assert.match(css, /\.bc-app-frame\s*\{[^}]*min-height:\s*0/);
  assert.doesNotMatch(css, /url\(|@import|https?:/);
  const landing = read('../frontend/arcade/index.html');
  assert.match(landing, /href="\/arcade\/bursa-city\/"/);
  assert.match(landing, /href="\/\?app=bursa-city"/);
  assert.ok(existsSync(new URL('../frontend/assets/app-icons/aizanoi-bursa-city.svg', import.meta.url)));
});
