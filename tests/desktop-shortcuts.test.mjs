import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_APPS } from '../frontend/js/v3/registry.js';
import { desktopAppIds } from './fixtures/desktop-shortcuts.mjs';

test('the curated desktop shortcuts match the list the browser smoke expects', () => {
  const source = readFileSync('frontend/js/v3/brand-platform.js', 'utf8');
  const ids = (name) => {
    const list = source.match(new RegExp(`const ${name}=Object\\.freeze\\(\\[([^\\]]*)\\]\\)`));
    assert.ok(list, `${name} is no longer a literal list in brand-platform.js; update this check`);
    return [...list[1].matchAll(/'([a-z0-9-]+)'/g)].map((match) => match[1]);
  };
  assert.deepEqual([...ids('PINNED'), ...ids('DESKTOP')], desktopAppIds);
  const catalog = new Set(ALL_APPS.map((app) => app.id));
  assert.deepEqual(desktopAppIds.filter((id) => !catalog.has(id)), [], 'a shortcut must open an app of the catalog');
});
