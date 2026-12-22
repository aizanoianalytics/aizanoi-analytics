import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'frontend/analytics/football/';
const html = readFileSync(`${DIR}index.html`, 'utf8');
const css = readFileSync(`${DIR}football.css`, 'utf8');
const scripts = [...readdirSync(DIR).filter((name) => name.endsWith('.js')).map((name) => DIR + name), ...readdirSync(`${DIR}views`).map((name) => `${DIR}views/${name}`)];

test('football centre page works under the strict site CSP', () => {
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/i);
  for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) if (!attributes.includes('ld+json')) assert.equal(body.trim(), '');
  for (const file of scripts) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|document\.write|setAttribute\('style'/, `${file} must build nodes, not markup`);
    assert.doesNotMatch(source, /fetch\(\s*['"`]https?:/, `${file} must not call other sites`);
  }
});

test('football centre credits the data and states its limits without JavaScript', () => {
  for (const text of ['Club Football Match Data', 'Adam Gábor', 'MIT', 'Football-Data.co.uk', 'openfootball', 'Elo ratings are our own', 'not betting advice', 'Not affiliated']) assert.ok(html.includes(text), text);
  for (const file of [`${DIR}index.html`, ...scripts]) assert.doesNotMatch(readFileSync(file, 'utf8'), /clubelo/i, `${file} must not use another site's ratings`);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/aizanoianalytics\.com\/analytics\/football\/">/);
  assert.match(html, /<noscript>/);
});

test('football centre is reachable from the static Analytics catalogue', () => {
  assert.ok(readFileSync('frontend/analytics/index.html', 'utf8').includes('href="/analytics/football/"'));
  assert.match(readFileSync('frontend/analytics/catalog.js', 'utf8'), /id:'football-centre'/);
});

test('football centre styles stay inside their own page', () => {
  for (const [, selector] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[}{])\s*([^{}@]+)\{/g)) for (const part of selector.split(/,(?![^(]*\))/)) assert.match(part, /\.fc\b|\.fc-|\.p-(?:home|draw|away)|aria-sort/, `unscoped selector: ${part.trim()}`);
});
