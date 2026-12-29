// Reads the rendered reference configuration the way Nginx does (exact, ^~ and
// regex precedence; location-level add_header replaces the inherited set), so
// the checks are about what a URL receives and not about how a line is written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const wrapper = path.join(repo, 'scripts/ci/with-production-nginx.sh');
const rendered = execFileSync('bash', [wrapper, '--print-config', '4174'], { encoding: 'utf8' });
// The shell prints its own form of the path (/c/... under Git Bash), so take the root from the rendered file.
const shellRoot = rendered.match(/^\s*root (.+);$/m)?.[1];
assert.ok(shellRoot, 'the rendered config must name a frontend document root');
const includeRoot = rendered.match(/^\s*include (.+)\/infra\/nginx\/snippets\/[^\s;]+;$/m)?.[1];
assert.ok(includeRoot, 'the rendered config must resolve snippet paths from the repository root');
const native = (file) => path.join(repo, path.relative(includeRoot, file));

function tokenize(text) {
  return text.match(/#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^\s{};"']+/g).filter((token) => !token.startsWith('#'));
}

function parse(text) {
  const tokens = tokenize(text);
  let at = 0;
  const block = () => {
    const nodes = [];
    let words = [];
    while (at < tokens.length) {
      const token = tokens[at++];
      if (token === '}') break;
      if (token === ';') { nodes.push({ words }); words = []; }
      else if (token === '{') { nodes.push({ words, body: block() }); words = []; }
      else words.push(token.replace(/^(["'])([\s\S]*)\1$/, '$2'));
    }
    return nodes.flatMap((node) => (node.words[0] === 'include' && node.words[1].startsWith(includeRoot) ? parse(readFileSync(native(node.words[1]), 'utf8')) : [node]));
  };
  return block();
}

const http = parse(rendered).find((node) => node.words[0] === 'http').body;
const server = http.find((node) => node.words[0] === 'server').body;
const locations = (body) => body.filter((node) => node.words[0] === 'location');

function choose(body, uri) {
  const all = locations(body);
  const exact = all.find(({ words }) => words[1] === '=' && words[2] === uri);
  if (exact) return exact;
  const prefix = all.filter(({ words }) => !['=', '~', '~*'].includes(words[1]) && uri.startsWith(words.at(-1)))
    .sort((a, b) => b.words.at(-1).length - a.words.at(-1).length)[0];
  if (prefix?.words[1] === '^~') return prefix;
  return all.find(({ words }) => ['~', '~*'].includes(words[1]) && new RegExp(words[2], words[1] === '~*' ? 'i' : '').test(uri)) ?? prefix;
}

/** What Nginx applies to one URL: the chain of blocks from the server inwards. */
function resolve(uri) {
  const chain = [server];
  for (let found = choose(server, uri); found; found = choose(found.body, uri)) chain.unshift(found.body);
  const nearest = (name) => chain.map((body) => body.filter((node) => node.words[0] === name)).find((nodes) => nodes.length) ?? [];
  return {
    headers: Object.fromEntries(nearest('add_header').map(({ words }) => [words[1].toLowerCase(), words[2]])),
    names: nearest('add_header').map(({ words }) => words[1].toLowerCase()),
    expires: nearest('expires')[0]?.words[1],
    returns: chain[0].find((node) => node.words[0] === 'return')?.words[1],
    type: chain[0].find((node) => node.words[0] === 'types')?.body[0].words[0] ?? nearest('default_type')[0]?.words[1],
    gzip: nearest('gzip_types')[0].words.slice(1),
  };
}

const SAMPLES = {
  shell: '/', module: '/js/v3/main.js', styles: '/styles/shell.css', image: '/assets/icons/x.svg', missing: '/404.html',
  news: '/news/index.json', arcade: '/arcade/chess/engine.js', kasaba: '/arcade/kasaba-arena/kb-view.wasm',
  kasabaApi: '/arcade/kasaba-arena/api/state', studio: '/arcade/magaza-studyosu/ui/app.js', tradeLive: '/arcade/trade-arena/live/manifest.json',
  markets: '/analytics/markets/index.html', marketsData: '/analytics/markets/data/manifest.json', hr: '/analytics/dashboards/new-hr-collection/pacs/index.html',
  world: '/worlds/aizanoi-225/js/main.js', worldKit: '/worlds/aizanoi-225/assets/tholos.glb', engine: '/worlds/shared/engine/player.js',
  engineKit: '/worlds/shared/assets/bath_hall.glb', preview: '/web-editor-preview/index.html',
};

test('every route receives the complete security header set exactly once', () => {
  const required = ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy', 'content-security-policy', 'strict-transport-security'];
  for (const [name, uri] of Object.entries(SAMPLES)) {
    assert.deepEqual([...resolve(uri).names].sort(), [...required].sort(), `${name} (${uri})`);
  }
});

test('script and style relaxations stay on the one route that needs them', () => {
  const allowed = {
    kasaba: ['wasm-unsafe-eval'], hr: ['unsafe-inline'], preview: ['unsafe-inline', 'unsafe-eval'],
  };
  for (const [name, uri] of Object.entries(SAMPLES)) {
    const policy = resolve(uri).headers['content-security-policy'];
    const directive = (key) => policy.match(new RegExp(`(?:^|; )${key} ([^;]*)`))?.[1] ?? '';
    const unsafe = new Set([...policy.matchAll(/'((?:wasm-)?unsafe-[a-z]+)'/g)].map((match) => match[1]));
    assert.deepEqual([...unsafe].sort(), [...(allowed[name] ?? [])].sort(), name);
    assert.equal(directive('object-src'), "'none'", name);
    assert.equal(directive('frame-ancestors'), "'self'", name);
  }
});

test('the Browser and Camera contract of docs/HERMES_OPERATIONS.md holds on the shell', () => {
  const { headers } = resolve('/');
  assert.match(headers['content-security-policy'], /frame-src 'self' https:;/);
  assert.match(headers['content-security-policy'], /media-src 'self' blob:;/);
  assert.equal(headers['permissions-policy'], 'geolocation=(), microphone=(self), camera=(self)');
});

test('unversioned code and data revalidate on every visit; only /assets/ may be reused', () => {
  for (const [name, uri] of Object.entries(SAMPLES)) {
    if (name === 'missing' || name === 'kasabaApi') continue; // error body; the API sends its own no-store
    assert.equal(resolve(uri).expires, name === 'image' ? '7d' : '-1', `${name} (${uri})`);
  }
});

test('world kits have a type gzip knows, and linked arcade guides open as text', () => {
  for (const uri of [SAMPLES.worldKit, SAMPLES.engineKit]) {
    const route = resolve(uri);
    assert.equal(route.type, 'model/gltf-binary', uri);
    assert.ok(route.gzip.includes(route.type), uri);
  }
  for (const type of ['text/xml', 'application/wasm', 'application/json', 'image/svg+xml']) assert.ok(resolve('/news/rss.xml').gzip.includes(type), type);
  assert.match(resolve('/arcade/chess/BOT_API.md').type, /^text\/plain/);
});

test('retired and private paths answer with an error', () => {
  const expected = { '/api/chat': '410', '/api/anything': '404', '/market/old': '410', '/ai': '410' };
  for (const [uri, code] of Object.entries(expected)) assert.equal(resolve(uri).returns, code, uri);
});

test('the CI wrapper serves the reference file: this checkout, no leftover placeholder, every snippet present', () => {
  assert.doesNotMatch(rendered.replace(/#[^\n]*/g, ''), /example\.com;|include snippets\//);
  assert.ok(server.some((node) => node.words.join(' ') === 'listen 127.0.0.1:4174'));
  assert.ok(server.some((node) => node.words.join(' ') === `root ${shellRoot}`));
  const included = new Set([...rendered.matchAll(/include (\S+\.conf\.example);/g)].map((match) => match[1]));
  for (const file of included) assert.ok(existsSync(native(file)), file);
  const shipped = readdirSync(path.join(repo, 'infra/nginx/snippets'));
  assert.deepEqual([...included].map((file) => path.basename(file)).sort(), shipped.sort(), 'a snippet nothing includes is dead policy');
});
