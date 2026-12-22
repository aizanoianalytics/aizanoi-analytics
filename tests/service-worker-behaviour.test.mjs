// Runs the real service worker against an in-memory Cache Storage. The contract
// test next door reads its source; this one would notice if the code stopped
// working while still looking the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const ORIGIN = 'https://example.test';
const absolute = (request) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;

function worker(network) {
  const store = new Map();
  const open = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const entries = store.get(name);
    return {
      put: async (request, response) => { entries.set(absolute(request), response); },
      match: async (request) => entries.get(absolute(request))?.clone(),
      delete: async (request) => entries.delete(absolute(request)),
      keys: async () => [...entries.keys()].map((url) => new Request(url)),
    };
  };
  const listeners = {};
  const calls = { claimed: 0, skipped: 0, asked: [] };
  const context = createContext({
    URL, Response, Error, Promise, console,
    Request: class extends Request { constructor(input, init) { super(typeof input === 'string' ? absolute(input) : input, init); } },
    caches: {
      open: async (name) => open(name), keys: async () => [...store.keys()], delete: async (name) => store.delete(name),
      match: async (request) => { for (const name of store.keys()) { const hit = await open(name).match(request); if (hit) return hit; } return undefined; },
    },
    fetch: async (request) => { calls.asked.push(new URL(absolute(request)).pathname); return network(new URL(absolute(request)).pathname, request); },
    importScripts: () => runInContext(readFileSync('frontend/release.js', 'utf8'), context),
  });
  context.self = context;
  context.location = { origin: ORIGIN };
  context.skipWaiting = async () => { calls.skipped += 1; };
  context.clients = { claim: async () => { calls.claimed += 1; } };
  context.addEventListener = (type, listener) => { listeners[type] = listener; };
  runInContext(readFileSync('frontend/service-worker.js', 'utf8'), context);
  const lifecycle = async (type) => { let work; listeners[type]({ waitUntil: (promise) => { work = promise; } }); await work; };
  const request = async (path, { mode = 'no-cors', method = 'GET' } = {}) => {
    let answer;
    const beside = [];
    listeners.fetch({ request: { url: absolute(path), method, mode }, respondWith: (promise) => { answer = promise; }, waitUntil: (promise) => { beside.push(promise); } });
    if (answer === undefined) return 'not intercepted';
    const text = await (await answer).text();
    await Promise.all(beside); // storing may finish after the visitor has the answer
    return text;
  };
  return { store, calls, lifecycle, request, current: () => context.AIZANOI_RELEASE.CACHE, setNetwork: (next) => { network = next; } };
}

const online = async (path) => new Response(`live ${path}`);
const offline = async () => { throw new TypeError('offline'); };

test('install stores the whole shell or nothing, and only then takes over', async () => {
  const good = worker(online);
  await good.lifecycle('install');
  assert.ok(good.store.get(good.current()).size > 20);
  assert.equal(good.calls.skipped, 1);

  const broken = worker(async (path) => (path === '/js/v3/shell.js' ? new Response('gone', { status: 404 }) : online(path)));
  await assert.rejects(broken.lifecycle('install'), /Precache failed for \/js\/v3\/shell\.js: 404/);
  assert.equal(broken.store.get(broken.current()).size, 0, 'no half-installed shell');
  assert.equal(broken.calls.skipped, 0, 'the previous worker stays in charge');
});

test('activation drops older shell caches, keeps foreign ones and claims open pages', async () => {
  const site = worker(online);
  await site.lifecycle('install');
  for (const name of ['aizanoi-os-shell-v0', 'aizanoi-field-shell-v3', 'somebody-elses-cache']) site.store.set(name, new Map());
  await site.lifecycle('activate');
  assert.deepEqual([...site.store.keys()].sort(), [site.current(), 'somebody-elses-cache'].sort());
  assert.equal(site.calls.claimed, 1);
});

test('visitors get the network answer first and the last seen copy when offline', async () => {
  const site = worker(online);
  await site.lifecycle('install');
  assert.equal(await site.request('/styles/news.css'), 'live /styles/news.css');
  site.setNetwork(async (path) => new Response(`newer ${path}`));
  assert.equal(await site.request('/styles/news.css'), 'newer /styles/news.css', 'a release is visible at once');
  assert.equal(await site.request('/news/', { mode: 'navigate' }), 'newer /news/');
  site.setNetwork(offline);
  assert.equal(await site.request('/styles/news.css'), 'newer /styles/news.css');
  assert.equal(await site.request('/news/', { mode: 'navigate' }), 'newer /news/');
  assert.equal(await site.request('/tv/', { mode: 'navigate' }), 'live /', 'an unseen page falls back to the shell');
  assert.equal(await site.request('/worlds/aizanoi-225/', { mode: 'navigate' }), 'live /worlds/', 'an unseen world falls back to the world landing');
  await assert.rejects(site.request('/styles/never-seen.css'), /offline/);
});

test('error pages are not remembered, and API calls, writes and other origins are left alone', async () => {
  const site = worker(online);
  await site.lifecycle('install');
  site.setNetwork(async () => new Response('broken', { status: 500 }));
  assert.equal(await site.request('/analytics/', { mode: 'navigate' }), 'broken');
  site.setNetwork(offline);
  assert.equal(await site.request('/analytics/', { mode: 'navigate' }), 'live /');
  site.calls.asked.length = 0;
  for (const args of [['/api/chat'], ['/js/v3/main.js', { method: 'POST' }], ['https://elsewhere.test/a.js'], ['/arcade/kasaba-arena/api/state']]) {
    assert.equal(await site.request(...args), 'not intercepted', args[0]);
  }
  assert.deepEqual(site.calls.asked, []);
});

test('the runtime cache stays bounded without evicting the offline shell', async () => {
  const site = worker(online);
  await site.lifecycle('install');
  const shell = [...site.store.get(site.current()).keys()];
  for (let index = 0; index < 150; index += 1) await site.request(`/data/${index}.json`);
  const kept = [...site.store.get(site.current()).keys()];
  assert.equal(kept.length - shell.length, 128);
  assert.ok(shell.every((url) => kept.includes(url)));
  assert.ok(kept.includes(`${ORIGIN}/data/149.json`) && !kept.includes(`${ORIGIN}/data/0.json`), 'the oldest go first');
});
