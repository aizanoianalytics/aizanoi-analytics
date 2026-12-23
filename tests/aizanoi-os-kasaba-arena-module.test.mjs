import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APPS } from '../frontend/js/v3/registry.js';

const root = new URL('../frontend/js/v3/apps/kasaba-arena/', import.meta.url);
const text = (path) => readFileSync(new URL(path, root), 'utf8');
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Kasaba Arena registers as a desktop module with its own icon and shortcut', () => {
  const manifest = JSON.parse(text('manifest.json'));
  assert.deepEqual(manifest, { manifestVersion: 1, id: 'kasaba-arena', type: 'desktop-app', entry: './src/index.js', enabledByDefault: true, requires: [], provides: ['desktop-app'] });
  const app = APPS.find((item) => item.id === 'kasaba-arena');
  assert.ok(app, 'registry must expose the kasaba-arena app');
  assert.equal(app.label, 'Kasaba Arena');
  assert.equal(app.short, 'Kasaba');
  assert.equal(app.group, 'explore');
  assert.equal(app.module, '/js/v3/apps/kasaba-arena/src/index.js');
  assert.equal(app.icon, '/assets/app-icons/aizanoi-kasaba-arena.svg');
  assert.match(read('../frontend/js/v3/brand-platform.js'), /'games','factory','snake-royale','kasaba-arena'/);
  assert.match(read('../frontend/assets/app-icons/aizanoi-kasaba-arena.svg'), /<svg[^>]*viewBox="0 0 96 96"/);
});

test('the in-shell surface frames the standalone document and shares no game code', () => {
  const src = text('src/index.js');
  assert.match(src, /const ROUTE = '\/arcade\/kasaba-arena\/';/, 'the module must point at the standalone route');
  assert.match(src, /createElement\('iframe'\)/, 'the in-shell surface frames the standalone document');
  assert.match(src, /frame\.src = ROUTE;/, 'the frame must load the standalone route');
  assert.match(src, /frame\.allow = 'fullscreen';/, 'only fullscreen delegation is granted to the frame');
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin may be referenced');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'no HTML string injection into shell markup');
  assert.doesNotMatch(src, /\.style\.|cssText|setAttribute\('style'/, 'CSP forbids inline style attributes');
  assert.doesNotMatch(src, /mq\.js|player\.js|kb-view\.wasm|import\s+.*arcade/, 'the module must not import standalone game code');
  assert.doesNotMatch(src, /\bapi\.|localStorage|sessionStorage|indexedDB|fetch\(/, 'zero capabilities, zero storage, zero network calls');
  assert.match(src, /container\.replaceChildren\(\)/, 'mount must clear the shell placeholder');
  assert.match(src, /return \(\) => \{[\s\S]*releaseStyles\(\);[\s\S]*frame\.src = 'about:blank';[\s\S]*root\.remove\(\);/, 'mount must return a cleanup that releases the frame and styles');
});

test('the module stylesheet stays same-origin and free of inline or external assets', () => {
  const css = text('src/app.css');
  assert.match(css, /\.ka-app\{/);
  assert.match(css, /\.ka-app-frame\{[^}]*min-height:0/);
  assert.doesNotMatch(css, /url\(|@import|https?:/, 'no external or data-url assets in the module stylesheet');
});
