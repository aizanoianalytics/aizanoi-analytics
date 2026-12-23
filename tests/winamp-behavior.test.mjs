/** Executes the real Winamp app with a fake audio element on the real Workspace core. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage } from './fixtures/app-harness.mjs';
import { makeEvent, MiniElement, until, wait } from './fixtures/mini-dom.mjs';
import { mount } from '../frontend/js/v3/apps/winamp/src/index.js';

const KEY = 'aizanoi-winamp-playlist-v1';
const library = readFileSync('frontend/js/v3/apps/winamp/assets/library.json', 'utf8');
const { tracks } = JSON.parse(library);
const session = { handlers:{}, metadata:null, setActionHandler(name, fn) { if (name === 'seekto') throw new TypeError('unsupported'); this.handlers[name] = fn; } };
Object.defineProperty(globalThis, 'navigator', { configurable:true, value:{ mediaSession:session } });
globalThis.MediaMetadata = class { constructor(init) { Object.assign(this, init); } };
Object.assign(MiniElement.prototype, {
  play() { if (this.failPlay) return Promise.reject(new DOMException('', this.failPlay)); this.playing = true; return Promise.resolve(); },
  pause() { this.playing = false; }, load() { this.loads = (this.loads || 0) + 1; },
});
Object.defineProperty(MiniElement.prototype, 'paused', { get() { return !this.playing; } });

async function open({ stored, options, prepare } = {}) {
  const page = await openPage(); const requests = []; session.metadata = null;
  globalThis.fetch = async (url) => { requests.push(url); return { ok:true, json:async () => JSON.parse(library) }; };
  if (stored !== undefined) localStorage.setItem(KEY, typeof stored === 'string' ? stored : JSON.stringify(stored));
  await prepare?.(page);
  const app = await mount({ container:page.container, capabilities:page.capabilities, options });
  return { page, app, requests, audio:page.find('[data-wa-audio]'), names:() => page.container.querySelectorAll('[data-wa-item] strong').map((node) => node.textContent) };
}
const libraryItems = (count) => tracks.slice(0, count).map(({ id, order, name }) => ({ source:'library', id, order, name }));

test('damaged saved playlists open: bad entries are dropped, good ones stay, nothing can point elsewhere', async () => {
  for (const stored of ['{broken', '"text"', '{"a":1}', 'null']) {
    const { page, names } = await open({ stored }); assert.equal(names().length, 0, stored); assert.ok(page.find('.az-winamp-empty'));
  }
  const { names, audio, page } = await open({ stored:[null, 5, { source:'library', id:'../../secret', order:1, name:'x' }, { source:'local', localKey:'gone', name:'y' }, { source:'workspace', name:'no id' }, ...libraryItems(1), { source:'library', id:tracks[1].id, order:2 }] });
  assert.deepEqual(names(), [tracks[0].name, 'Untitled track']);
  page.click('[data-wa-item="0"]'); await until(() => audio.playing); assert.equal(audio.src, tracks[0].url);
});

test('opening downloads only the track list; audio is requested when a track is played', async () => {
  const { names, audio, requests, page } = await open();
  await until(() => names().length === 60);
  assert.deepEqual(requests, ['/js/v3/apps/winamp/assets/library.json']); assert.equal(audio.hasAttribute('src'), false);
  page.click('[data-wa-next]'); await until(() => audio.playing);
  page.click('[data-wa-prev]'); await until(() => audio.src === tracks[59].url);
});

test('broken browser storage still plays the shipped library and keeps saved entries', async () => {
  const stored = [...libraryItems(1), { source:'workspace', id:'file-1', name:'Mine' }];
  const { names, page } = await open({ stored, prepare:(target) => { target.capabilities.filesystem.allNodes = async () => { throw new Error('Storage blocked.'); }; } });
  assert.deepEqual(names(), [tracks[0].name, 'Mine']); assert.match(page.notices[0].body, /Storage blocked/);
});

test('files that cannot be saved play for now and the visitor is told', async () => {
  const { page, names, audio } = await open({ stored:[] });
  page.fake.control.failPut = (node) => (node.name === 'big.mp3' ? new DOMException('', 'QuotaExceededError') : null);
  const input = page.find('[data-wa-file-input]'); input.files = ['a.mp3', 'big.mp3'].map((name) => Object.assign(new Blob([name], { type:'audio/mpeg' }), { name }));
  input.dispatchEvent(makeEvent('change')); await until(() => audio.playing);
  assert.deepEqual(names(), ['a.mp3', 'big.mp3']); assert.match(page.notices[0].body, /big\.mp3 was not saved/);
  assert.equal(JSON.parse(localStorage.getItem(KEY)).length, 1, 'a session-only file is not promised for later');
});

test('keyboard focus stays with the track while reordering and removing', async () => {
  const { page, names } = await open({ stored:libraryItems(3) });
  const press = (selector) => { const node = page.find(selector); node.focus(); node.click(); };
  press('[data-wa-move-up="2"]'); assert.equal(names()[1], tracks[2].name); assert.equal(document.activeElement.dataset.waMoveUp, '1');
  press('[data-wa-move-up="1"]'); assert.equal(document.activeElement.dataset.waItem, '0', 'its Up button is now disabled');
  press('[data-wa-remove="2"]'); assert.equal(document.activeElement.dataset.waRemove, '1');
  press('[data-wa-remove="1"]'); press('[data-wa-remove="0"]');
  assert.ok(document.activeElement.isConnected); assert.notEqual(document.activeElement, document.body);
});

test('an undecodable file is reported once and Play tries it again', async () => {
  const { page, audio } = await open({ stored:libraryItems(1) });
  audio.failPlay = 'NotSupportedError'; page.click('[data-wa-play]'); await wait(5);
  audio.error = { code:4 }; audio.dispatchEvent(makeEvent('error'));
  assert.equal(page.notices.length, 1); assert.match(page.notices[0].body, /could not load or decode/);
  audio.failPlay = null; audio.error = null; page.click('[data-wa-play]'); await until(() => audio.playing);
});

test('pausing during a slow load does not resume the previous track under the new title', async () => {
  const { page, audio } = await open({ stored:[...libraryItems(1)], prepare:async (target) => {
    const node = await target.fs.createFile({ name:'slow.mp3', parent:target.fs.MUSIC_ID, blob:new Blob(['a'], { type:'audio/mpeg' }) });
    localStorage.setItem(KEY, JSON.stringify([...libraryItems(1), { source:'workspace', id:node.id, name:'slow.mp3' }]));
  } });
  page.click('[data-wa-item="0"]'); await until(() => audio.playing);
  page.click('[data-wa-item="1"]'); page.click('[data-wa-pause]'); await wait(20);
  page.click('[data-wa-play]'); await until(() => audio.src.startsWith('blob:'));
  assert.match(page.find('[data-wa-track]').textContent, /slow\.mp3/);
});

test('media keys follow the player and closing gives everything back', async () => {
  const { page, app, audio } = await open({ stored:libraryItems(2) });
  assert.equal(session.metadata, null);
  page.click('[data-wa-play]'); await until(() => audio.playing);
  assert.equal(session.metadata.title, tracks[0].name);
  session.handlers.nexttrack(); await until(() => audio.src === tracks[1].url); session.handlers.pause(); assert.equal(audio.playing, false);
  audio.currentTime = 65; audio.duration = 130; audio.dispatchEvent(makeEvent('timeupdate'));
  assert.equal(page.find('[data-wa-seek]').getAttribute('aria-valuetext'), '01:05 of 02:10');
  app.cleanup();
  assert.equal(session.metadata, null); assert.equal(session.handlers.play, null); assert.equal(audio.hasAttribute('src'), false);
  assert.equal(page.container.listenerCount() + audio.listenerCount(), 0);
});
