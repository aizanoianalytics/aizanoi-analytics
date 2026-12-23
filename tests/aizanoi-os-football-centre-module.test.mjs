import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APPS } from '../frontend/js/v3/registry.js';

const root = new URL('../frontend/js/v3/apps/football-centre/', import.meta.url);
const text = (path) => readFileSync(new URL(path, root), 'utf8');
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Football Centre registers as a desktop module with its own icon and shortcut', () => {
  const manifest = JSON.parse(text('manifest.json'));
  assert.deepEqual(manifest, { manifestVersion: 1, id: 'football-centre', type: 'desktop-app', entry: './src/index.js', enabledByDefault: true, requires: [], provides: ['desktop-app'] });
  const app = APPS.find((item) => item.id === 'football-centre');
  assert.ok(app, 'registry must expose the football-centre app');
  assert.equal(app.label, 'Football Centre');
  assert.equal(app.short, 'Football');
  assert.equal(app.group, 'studio');
  assert.equal(app.module, '/js/v3/apps/football-centre/src/index.js');
  assert.equal(app.icon, '/assets/app-icons/aizanoi-football-centre.svg');
  assert.match(read('../frontend/js/v3/brand-platform.js'), /'magaza-studyosu','football-centre'/);
  assert.match(read('../frontend/assets/app-icons/aizanoi-football-centre.svg'), /<svg[^>]*viewBox="0 0 96 96"/);
  // The shortcut frames a route the analytics catalog already publishes.
  const catalog = read('../frontend/analytics/catalog.js');
  assert.match(catalog, /id:'football-centre'/);
  assert.match(catalog, /landing:'\/analytics\/football\/'/);
});

test('the in-shell surface frames the standalone route and shares no centre code', () => {
  const src = text('src/index.js');
  assert.match(src, /const ROUTE = '\/analytics\/football\/';/, 'the module must point at the standalone route');
  assert.match(src, /createElement\('iframe'\)/, 'the in-shell surface frames the standalone document');
  assert.match(src, /frame\.src = ROUTE;/, 'the frame must load the standalone route');
  assert.match(src, /frame\.title = 'Football Centre';/);
  assert.doesNotMatch(src, /frame\.allow/, 'the centre needs no delegated capability');
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin may be referenced');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'no HTML string injection into shell markup');
  assert.doesNotMatch(src, /\.style\.|cssText|setAttribute\('style'/, 'CSP forbids inline style attributes');
  assert.doesNotMatch(src, /views\/|data\.js|core\.js|import\s+.*football/, 'the module must not import centre code or data');
  assert.doesNotMatch(src, /\bapi\.|localStorage|sessionStorage|indexedDB|fetch\(/, 'zero capabilities, zero storage, zero network calls');
  assert.match(src, /container\.replaceChildren\(\)/, 'mount must clear the shell placeholder');
  assert.match(src, /return \(\) => \{[\s\S]*releaseStyles\(\);[\s\S]*frame\.src = 'about:blank';[\s\S]*root\.remove\(\);/, 'mount must return a cleanup that releases the frame and styles');
});

test('the module stylesheet stays same-origin and free of inline or external assets', () => {
  const css = text('src/app.css');
  assert.match(css, /\.fc-app\{/);
  assert.match(css, /\.fc-app-frame\{[^}]*min-height:0/);
  assert.doesNotMatch(css, /url\(|@import|https?:/, 'no external or data-url assets in the module stylesheet');
  assert.doesNotMatch(css, /font-size:\s*(?:[0-9]|10)(?:\.\d+)?px/, 'no functional typography below 11px');
});
