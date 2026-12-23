/** Executes the real Camera app with a fake device on the real Workspace core. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './fixtures/app-harness.mjs';
import { makeEvent, until, wait } from './fixtures/mini-dom.mjs';
import { mount } from '../frontend/js/v3/apps/camera/src/index.js';

function device({ gate = Promise.resolve(), error = null } = {}) {
  const tracks = [];
  return {
    tracks, live:() => tracks.filter((track) => track.readyState === 'live').length,
    isAvailable:() => true,
    async getUserMedia() {
      await gate; if (error) throw error;
      const ended = [];
      const track = { readyState:'live', stop() { this.readyState = 'ended'; }, addEventListener:(_, fn) => ended.push(fn), unplug() { this.readyState = 'ended'; ended.forEach((fn) => fn()); } };
      tracks.push(track); return { getTracks:() => [track], getVideoTracks:() => [track] };
    },
  };
}
async function start(media, page) {
  page ||= await openPage(); page.capabilities.media = media;
  const mounting = mount({ container:page.container, capabilities:page.capabilities });
  const video = page.find('[data-cam-video]'); Object.assign(video, { play:async () => {}, videoWidth:4, videoHeight:3, readyState:4 });
  const canvas = page.find('[data-cam-canvas]');
  canvas.getContext = () => ({ save() {}, restore() {}, translate() {}, scale() {}, drawImage() {} });
  canvas.toBlob = (done, type) => done(new Blob(['jpeg'], { type }));
  return { page, app:await mounting };
}
const off = (page) => page.find('[data-cam-off]');

test('every way out releases the camera: Stop, close, page hidden, closing during the permission prompt', async () => {
  for (const exit of ['stop', 'close', 'pagehide']) {
    const media = device(); const { page, app } = await start(media);
    page.click('[data-cam-start]'); await until(() => media.live() === 1); await wait(5);
    if (exit === 'stop') page.click('[data-cam-stop]'); else if (exit === 'close') app.cleanup(); else page.window.dispatchEvent(makeEvent('pagehide'));
    assert.equal(media.live(), 0, exit);
    if (exit === 'stop') { assert.equal(off(page).hidden, false); page.click('[data-cam-start]'); await until(() => media.live() === 1); }
  }
  let allow; const media = device({ gate:new Promise((resolve) => { allow = resolve; }) });
  const { page, app } = await start(media); page.click('[data-cam-start]'); app.cleanup(); allow(); await wait(10);
  assert.equal(media.tracks.length, 1); assert.equal(media.live(), 0);
});

test('an unplugged camera is reported instead of freezing on its last frame', async () => {
  const media = device(); const { page } = await start(media);
  page.click('[data-cam-start]'); await until(() => media.live() === 1); await wait(5);
  assert.equal(document.activeElement, document.body);
  media.tracks[0].unplug();
  assert.equal(off(page).dataset.camState, 'ended'); assert.equal(off(page).hidden, false);
  assert.equal(page.find('[data-cam-shot]').disabled, true);
});

test('keyboard focus moves from Start to Stop and back', async () => {
  const media = device(); const { page } = await start(media);
  page.find('[data-cam-start]').focus(); page.click('[data-cam-start]'); await until(() => media.live() === 1); await wait(5);
  assert.equal(document.activeElement, page.find('[data-cam-stop]'));
  page.click('[data-cam-stop]'); assert.equal(document.activeElement, page.find('[data-cam-start]'));
});

test('a photo is saved once, under local time, and shown without a page request', async () => {
  const media = device(); const { page, app } = await start(media);
  page.click('[data-cam-start]'); await until(() => !page.find('[data-cam-shot]').disabled);
  const before = new Date(); page.click('[data-cam-shot]'); page.click('[data-cam-shot]');
  await until(() => page.find('img[data-photo-src]')?.src.startsWith('blob:'));
  const photos = await page.fs.childrenOf(page.fs.PICTURES_ID);
  assert.equal(photos.length, 1);
  const [, day, hour] = /^photo-\d{4}-\d\d-(\d\d)T(\d\d)-\d\d-\d\d\.jpg$/.exec(photos[0].name);
  assert.ok(Math.abs(new Date(before.getFullYear(), before.getMonth(), Number(day), Number(hour)) - before) <= 3600e3);
  await page.fs.trashNode(photos[0].id); await until(() => !page.find('img[data-photo-src]'));
  app.cleanup(); assert.deepEqual(new Set(page.revoked), new Set(page.created));
  assert.equal(page.window.listenerCount() + page.container.listenerCount() + page.find('[data-cam-video]').listenerCount(), 0);
});

test('a full disk and a blocked permission are explained', async () => {
  const media = device(); const { page } = await start(media);
  page.click('[data-cam-start]'); await until(() => !page.find('[data-cam-shot]').disabled);
  page.fake.control.failPut = () => new DOMException('', 'QuotaExceededError');
  page.click('[data-cam-shot]'); await until(() => page.notices.some((notice) => /storage is full/i.test(notice.body)));
  const denied = await start(device({ error:new DOMException('no', 'NotAllowedError') }));
  denied.page.click('[data-cam-start]'); await until(() => off(denied.page).dataset.camState === 'denied');
  assert.equal(denied.page.find('[data-cam-stop]').hidden, true);
});
