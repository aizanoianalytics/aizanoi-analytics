import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { APPS, appById } from '../frontend/js/v3/registry.js';

const read = (path) => readFileSync(path, 'utf8');

test('standalone Wars is retired from files, catalog and discovery while Factory remains independent', () => {
  for (const path of ['frontend/arcade/aizanoi-wars', 'frontend/js/v3/apps/aizanoi-wars', 'frontend/assets/icons/aizanoi-wars.svg']) {
    assert.equal(existsSync(path), false, path);
  }
  assert.equal(appById('aizanoi-wars'), null);
  assert.ok(APPS.some(app => app.id === 'factory'));
  for (const path of ['frontend/js/v3/registry.js', 'frontend/js/v3/main.js', 'frontend/js/v3/brand-platform.js', 'frontend/js/v3/module-registry.generated.js', 'frontend/arcade/index.html', 'frontend/forge/index.html', 'frontend/sitemap.xml', 'scripts/news/build-news.mjs', 'frontend/arcade/index.md', 'frontend/js/v3/apps/index.md']) {
    assert.doesNotMatch(read(path), /aizanoi-wars|Aizanoi Wars/, path);
  }
  assert.match(read('frontend/arcade/index.html'), /href="\/arcade\/factory\/"/);
  assert.match(read('frontend/js/v3/brand-platform.js'), /'games','factory','snake-royale'/);
  assert.match(read('frontend/js/v3/apps/factory/src/index.js'), /\/arcade\/factory\//);
});

test('Factory owns its unchanged combat engine and license without retired-route dependencies', () => {
  for (const path of ['index.html', 'factory.css', 'factory.js', 'vehicles.js', 'factory_interior.js', 'engine.js']) {
    assert.doesNotMatch(read(`frontend/arcade/factory/${path}`), /\/arcade\/aizanoi-wars|\/apps\/aizanoi-wars/);
  }
  assert.ok(existsSync('frontend/arcade/factory/THIRD_PARTY_NOTICES.txt'));
  const engine = readFileSync('frontend/arcade/factory/engine.js');
  assert.equal(createHash('sha256').update(engine).digest('hex'), 'cd6e7b0937770d63671f8da4216d0b3c9691047133875b22231027a43431c112');
  const source = read('frontend/arcade/factory/factory.js');
  for (const feature of ['createCyborgSystem', 'enterTourMode', 'enterCombatMode', 'factory-parachute-rig', 'extractReady', 'E.createCombat', 'E.createWeapon', 'E.createEnemies']) assert.ok(source.includes(feature), feature);
});

test('Wars retired paths cannot survive in the service worker denylist gap', () => {
  const sw = read('frontend/service-worker.js');
  for (const path of ['/arcade/aizanoi-wars', '/js/v3/apps/aizanoi-wars', '/assets/icons/aizanoi-wars.svg']) assert.ok(sw.includes(`'${path}'`), path);
  assert.doesNotMatch(sw, /RETIRED_PATHS=\[[^\]]*'\/arcade\/factory/);
});
