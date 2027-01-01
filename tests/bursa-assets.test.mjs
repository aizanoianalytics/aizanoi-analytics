import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAsset } from '../frontend/arcade/bursa-city/js/core/asset.js';

const url = new URL('https://example.test/data/world/ground.bin');

test('Bursa City: model preloads keep at most eight bodies in flight and drain the queue', async (t) => {
  let active = 0, peak = 0;
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    async arrayBuffer() {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => { setImmediate(resolve); });
      active--;
      return new ArrayBuffer(1);
    },
  }));
  const files = await Promise.all(Array.from({ length: 21 }, () => loadAsset(url)));
  assert.equal(files.length, 21);
  assert.equal(peak, 8);
  assert.equal(active, 0);
});

test('Bursa City: a connection reset and interrupted body recover without restarting boot', async (t) => {
  const requests = t.mock.method(globalThis, 'fetch', async () => {
    if (requests.mock.callCount() === 0) throw new TypeError('Failed to fetch');
    if (requests.mock.callCount() === 1) return new Response(new ReadableStream({
      start(controller) { controller.error(new TypeError('connection reset')); },
    }));
    return new Response(new Uint8Array([8, 7]));
  });
  assert.deepEqual([...new Uint8Array(await loadAsset(url))], [8, 7]);
  assert.equal(requests.mock.callCount(), 3);
});

test('Bursa City: missing assets identify the path and status without repeated requests', async (t) => {
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(loadAsset(url), /world\/ground\.bin.*404/);
  assert.equal(requests.mock.callCount(), 1);
});

test('Bursa City: transient server failures retry, invalid JSON is not a network retry', async (t) => {
  const requests = t.mock.method(globalThis, 'fetch', async () => requests.mock.callCount() === 0
    ? new Response(null, { status: 503 }) : new Response('<html>'));
  await assert.rejects(loadAsset(url, 'json'), /ground\.bin.*JSON/);
  assert.equal(requests.mock.callCount(), 2);
});

test('Bursa City: permanent network errors stop after three attempts', async (t) => {
  const requests = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(loadAsset(url), /ground\.bin.*network/i);
  assert.equal(requests.mock.callCount(), 3);
});
