import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APPS } from '../frontend/js/v3/registry.js';

const root = new URL('../frontend/js/v3/apps/magaza-studyosu/', import.meta.url);
const text = (path) => readFileSync(new URL(path, root), 'utf8');
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Mağaza Stüdyosu registers as a desktop module with its own icon and shortcut', () => {
  const manifest = JSON.parse(text('manifest.json'));
  assert.deepEqual(manifest, { manifestVersion: 1, id: 'magaza-studyosu', type: 'desktop-app', entry: './src/index.js', enabledByDefault: true, requires: [], provides: ['desktop-app'] });
  const app = APPS.find((item) => item.id === 'magaza-studyosu');
  assert.ok(app, 'registry must expose the magaza-studyosu app');
  assert.equal(app.label, 'Mağaza Stüdyosu');
  assert.equal(app.short, 'Mağaza');
  assert.equal(app.group, 'explore');
  assert.equal(app.module, '/js/v3/apps/magaza-studyosu/src/index.js');
  assert.equal(app.icon, '/assets/app-icons/aizanoi-magaza-studyosu.svg');
  assert.match(read('../frontend/js/v3/brand-platform.js'), /'kasaba-arena','magaza-studyosu'/);
  assert.match(read('../frontend/assets/app-icons/aizanoi-magaza-studyosu.svg'), /<svg[^>]*viewBox="0 0 96 96"/);
  assert.match(read('../frontend/arcade/index.html'), /href="\/\?app=magaza-studyosu"/);
});

test('the in-shell surface frames the standalone document and shares no studio code', () => {
  const src = text('src/index.js');
  assert.match(src, /const ROUTE = '\/arcade\/magaza-studyosu\/';/, 'the module must point at the standalone route');
  assert.match(src, /createElement\('iframe'\)/, 'the in-shell surface frames the standalone document');
  assert.match(src, /frame\.src = ROUTE;/, 'the frame must load the standalone route');
  assert.match(src, /frame\.title = 'Mağaza Stüdyosu';/);
  assert.doesNotMatch(src, /frame\.allow/, 'the studio needs no delegated capability');
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin may be referenced');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'no HTML string injection into shell markup');
  assert.doesNotMatch(src, /\.style\.|cssText|setAttribute\('style'/, 'CSP forbids inline style attributes');
  assert.doesNotMatch(src, /engine\/sim\.js|ui\/app\.js|import\s+.*magaza/, 'the module must not import standalone studio code');
  assert.doesNotMatch(src, /\bapi\.|localStorage|sessionStorage|indexedDB|fetch\(/, 'zero capabilities, zero storage, zero network calls');
  assert.match(src, /container\.replaceChildren\(\)/, 'mount must clear the shell placeholder');
  assert.match(src, /return \(\) => \{[\s\S]*releaseStyles\(\);[\s\S]*frame\.src = 'about:blank';[\s\S]*root\.remove\(\);/, 'mount must return a cleanup that releases the frame and styles');
});

test('the module stylesheet stays same-origin and free of inline or external assets', () => {
  const css = text('src/app.css');
  assert.match(css, /\.ms-app\{/);
  assert.match(css, /\.ms-app-frame\{[^}]*min-height:0/);
  assert.doesNotMatch(css, /url\(|@import|https?:/, 'no external or data-url assets in the module stylesheet');
});
