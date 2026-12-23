/** The offline copy is made beside the visit: it may be slow or fail without the visitor noticing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function worker({ put, online = true }) {
  const listeners = {}, stored = [];
  const cache = { put:async (request, response) => { await put(request); stored.push(new URL(request.url).pathname); await response.text(); }, match:async () => new Response('old copy'), keys:async () => [], delete:async () => true };
  const context = {
    URL, Response, console:{ warn() {} }, importScripts() {},
    caches:{ open:async () => cache, match:cache.match, keys:async () => [] },
    fetch:async (request) => { if (!online) throw new TypeError('offline'); return new Response(`live ${new URL(request.url).pathname}`); },
    self:{ AIZANOI_RELEASE:{ CACHE:'now' }, location:{ origin:'https://example.test' }, addEventListener:(type, fn) => { listeners[type] = fn; } },
  };
  runInNewContext(readFileSync(new URL('../frontend/service-worker.js', import.meta.url), 'utf8'), context);
  return { stored, visit(path, mode = 'no-cors') {
    let answer; const beside = [];
    listeners.fetch({ request:{ url:`https://example.test${path}`, method:'GET', mode }, respondWith:(promise) => { answer = promise; }, waitUntil:(promise) => beside.push(promise) });
    return { answer, beside };
  } };
}

for (const [path, mode] of [['/styles/shell.css'], ['/news/', 'navigate']]) {
  test(`${path}: the answer does not wait for the cache, and the worker stays alive until it is stored`, async () => {
    let release; const slow = new Promise((resolve) => { release = resolve; });
    const site = worker({ put:() => slow });
    const visit = site.visit(path, mode);
    assert.equal(await (await visit.answer).text(), `live ${path}`);
    assert.deepEqual(site.stored, []);
    assert.equal(visit.beside.length, 1);
    release();
    await visit.beside[0];
    assert.deepEqual(site.stored, [path]);
  });
  test(`${path}: a full disk never replaces a good answer with an old copy or an error`, async () => {
    const visit = worker({ put:async () => { throw new DOMException('full', 'QuotaExceededError'); } }).visit(path, mode);
    assert.equal(await (await visit.answer).text(), `live ${path}`);
    await visit.beside[0];
  });
}

test('price archives of several megabytes are not kept on the visitor\'s device', async () => {
  const site = worker({ put:async () => {} });
  const visit = site.visit('/arcade/trade-arena/data/raw/crypto/1h/BTC.json');
  assert.equal(await (await visit.answer).text(), 'live /arcade/trade-arena/data/raw/crypto/1h/BTC.json');
  assert.deepEqual(visit.beside, []);
});

test('offline, the stored copy answers', async () => {
  const site = worker({ put:async () => {}, online:false });
  assert.equal(await (await site.visit('/styles/shell.css').answer).text(), 'old copy');
  assert.equal(await (await site.visit('/news/', 'navigate').answer).text(), 'old copy');
});
