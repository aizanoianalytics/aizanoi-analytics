// What the world makes a visitor download, and whether it survives a release.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { MODULES } from '../frontend/worlds/aizanoi-225/js/module-list.js';
import { KIT_MANIFEST } from '../frontend/worlds/aizanoi-225/js/builders.js';
import { readGlb, unusedBytes } from '../scripts/compact-world-glb.mjs';

const JS = new URL('../frontend/worlds/aizanoi-225/js/', import.meta.url);
const WORLDS = new URL('../frontend/worlds/', import.meta.url);
const source = (url) => readFileSync(url, 'utf8');

function graph(entry) {
  const seen = new Set();
  const visit = (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    for (const m of source(url).matchAll(/(?:^|\n)\s*(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]/g)) visit(new URL(m[1], url));
  };
  visit(entry);
  return [...seen].sort();
}

test('the preload list is the real import graph of the world', () => {
  // A module missing here can reach a returning visitor from a week-old cache
  // while main.js is new; one too many is a wasted download.
  assert.deepEqual(MODULES.map((m) => new URL(m, JS).href).sort(), graph(new URL('main.js', JS)));
});

test('bootstrap depends only on files that are never cached for days', () => {
  for (const url of graph(new URL('bootstrap.js', JS))) assert.ok(url.startsWith(JS.href), url);
});

test('no model ships bytes that nothing draws', () => {
  const files = ['aizanoi-225/assets/', 'shared/assets/'].flatMap((dir) => readdirSync(new URL(dir, WORLDS))
    .filter((f) => f.endsWith('.glb')).map((f) => new URL(dir + f, WORLDS)));
  assert.equal(files.length, KIT_MANIFEST.length, 'every shipped model is used, every used model ships');
  for (const file of files) {
    const wasted = unusedBytes(readGlb(readFileSync(file)));
    assert.ok(wasted < 256, `${file.pathname.split('/').pop()}: ${wasted} unused bytes; run scripts/compact-world-glb.mjs --write`);
  }
});

test('entering the world stays under its download budget', () => {
  const total = [...MODULES, ...KIT_MANIFEST.map((k) => `../assets/${k.file}`)]
    .reduce((sum, path) => sum + statSync(new URL(path, JS)).size, 0);
  assert.ok(total < 3_100_000, `${total} bytes uncompressed`);
});

test('every hand-written shader writes the depth the renderer compares', () => {
  assert.match(source(new URL('main.js', JS)), /logarithmicDepthBuffer: true/);
  const water = source(new URL('shared/engine/water.js', WORLDS));
  const shaders = [...water.matchAll(/const (\w+) = \/\* glsl \*\/`([\s\S]*?)`;/g)];
  assert.equal(shaders.length, 4);
  for (const [, name, code] of shaders) {
    const kind = name.endsWith('VERTEX') ? 'vertex' : 'fragment';
    assert.ok(code.includes(`#include <logdepthbuf_pars_${kind}>`) && code.includes(`#include <logdepthbuf_${kind}>`),
      `${name} is depth-tested against another scale and disappears`);
  }
  // Why it matters, in numbers: water 20 units away, ground 21 units away.
  const [near, far] = [0.3, 3000];
  const ordinary = (d) => (1 / near - 1 / d) / (1 / near - 1 / far);
  const logarithmic = (d) => Math.log2(1 + d) / Math.log2(far + 1);
  assert.ok(ordinary(20) > logarithmic(21), 'the water loses against ground behind it');
  assert.ok(logarithmic(20) < logarithmic(21));
});

test('nothing in the world writes inline styles into markup: its CSP drops them', () => {
  for (const url of graph(new URL('main.js', JS)).filter((u) => !u.includes('/vendor/')).map((u) => new URL(u))) {
    assert.doesNotMatch(source(url), /style="|setAttribute\('style'/, url.pathname.split('/').pop());
  }
});
