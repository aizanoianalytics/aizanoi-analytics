/* Kasaba Arena's player script: slow downloads, background tabs and server polling. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import vm from 'node:vm';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

const dir = new URL('../frontend/arcade/kasaba-arena/', import.meta.url);
const settle = () => new Promise((resolve) => { setTimeout(resolve, 120); }); // real unzip work happens off the main thread

function boot({ hidden = false } = {}) {
  const env = createWindow();
  const html = readFileSync(new URL('index.html', dir), 'utf8');
  env.document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<template[\s\S]*?<\/template>/, '');
  env.document.hidden = hidden;
  env.requests = [];
  Object.assign(env.window, {
    Blob, DecompressionStream, TextDecoder, load() {},
    fetch: async (url) => {
      env.requests.push(url);
      return new Response(gzipSync(JSON.stringify({ sim: { tick: env.requests.length } })), { status: 200, headers: { ETag: `"${env.requests.length}"` } });
    },
  });
  env.wasmArrives = () => {
    env.document.getElementById('glcanvas').onkeydown = () => {};
    env.window.wasm_memory = { buffer: new ArrayBuffer(4096) };
    env.window.wasm_exports = { kb_state_alloc: () => 8, kb_state_apply: () => 0, kb_view_connected: () => (env.connected ? 1 : 0) };
    env.clock.frame();
  };
  env.show = (visible) => { env.document.hidden = !visible; env.fire(env.document, 'visibilitychange'); };
  env.status = () => env.document.getElementById('status').textContent;
  vm.createContext(env.window);
  vm.runInContext(readFileSync(new URL('player.js', dir), 'utf8'), env.window);
  return env;
}

test('a download slower than 30 seconds still starts the game, and a silent server is still reported', async () => {
  const env = boot();
  assert.match(env.status(), /indiriliyor/);
  env.clock.advance(60000);
  assert.doesNotMatch(env.status(), /başlatılamadı/);
  env.wasmArrives(); await settle();
  assert.equal(env.requests.length, 1);
  env.connected = true; env.clock.advance(200);
  assert.equal(env.document.getElementById('status').hidden, true);

  const silent = boot();
  silent.wasmArrives(); await settle();
  silent.clock.advance(30000);
  assert.match(silent.status(), /30 saniye içinde alınamadı/);
});

test('a server that answers with an error is retried until it comes back', async () => {
  const env = boot();
  const real = env.window.fetch;
  env.window.fetch = async () => new Response('', { status: 502 });
  env.wasmArrives(); await settle();
  assert.match(env.status(), /bağlanılamadı[\s\S]*HTTP 502/);
  for (let i = 0; i < 8; i++) { env.clock.advance(15000); await settle(); }
  assert.doesNotMatch(env.status(), /başlatılamadı/, 'two minutes of errors must not end the page');
  env.window.fetch = real; env.connected = true;
  env.clock.advance(15000); await settle(); env.clock.advance(200);
  assert.equal(env.document.getElementById('status').hidden, true);
});

test('a tab opened in the background does not fail before anybody looks at it', async () => {
  const env = boot({ hidden: true });
  env.wasmArrives(); await settle();
  env.clock.advance(120000);
  assert.doesNotMatch(env.status(), /başlatılamadı/);
  env.show(true); await settle();
  env.connected = true; env.clock.advance(200);
  assert.equal(env.document.getElementById('status').hidden, true);
});

test('a hidden tab stops polling and refreshes at once on return, without a stale warning', async () => {
  const env = boot();
  env.wasmArrives(); await settle();
  env.connected = true; env.clock.advance(200);
  env.clock.advance(3000); await settle();
  const before = env.requests.length;
  assert.ok(before >= 2);
  env.show(false);
  for (let i = 0; i < 20; i++) { env.clock.advance(6000); await Promise.resolve(); }
  await settle();
  assert.equal(env.requests.length, before);
  env.show(true); await settle();
  assert.equal(env.requests.length, before + 1);
  assert.equal(env.document.getElementById('status').hidden, true, 'no stale warning for the time away');
});
