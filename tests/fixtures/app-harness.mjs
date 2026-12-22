/** Mount a real AizanoiOS file app on the real Workspace core, with an in-memory database and a minimal DOM. */
import { createFakeIndexedDB } from './fake-indexeddb.mjs';
import { installDom, makeEvent, until } from './mini-dom.mjs';

let runs = 0;
export async function openPage({ fake = createFakeIndexedDB(), storage = null } = {}) {
  const page = installDom();
  if (storage) globalThis.sessionStorage = storage;
  globalThis.indexedDB = fake.indexedDB;
  // Each page here is its own world; cross-tab messages are covered by workspace-storage.test.mjs.
  globalThis.BroadcastChannel = undefined;
  runs += 1;
  const fs = await import(`../../frontend/js/v3/workspace/fs.js?harness=${runs}`);
  const { aizanoiDialog, aizanoiPrompt } = await import('../../frontend/js/v3/workspace/dialog.js');
  const { createDraftKeeper } = await import('../../frontend/js/v3/workspace/drafts.js');
  const notices = [], sounds = [], opened = [];
  const capabilities = {
    filesystem:{
      ...fs, documentsId:fs.DOCUMENTS_ID, picturesId:fs.PICTURES_ID, musicId:fs.MUSIC_ID, recycleId:fs.RECYCLE_ID, createDraftKeeper,
      exportBackup:async () => new Blob(['{}']), importBackup:async () => ({ nodeCount:5 }), requestPersistence:async () => null,
      storageStatus:async () => ({ supported:true, persisted:false, usage:1024, quota:2048 }),
    },
    dialog:{ confirm:aizanoiDialog, prompt:aizanoiPrompt },
    notifications:{ notify:(title, body, kind) => notices.push({ title, body, kind }) },
    sound:{ play:(name) => sounds.push(name) },
    apps:{ open:(id, options) => opened.push({ id, options }) },
  };
  const dialog = () => document.querySelector('[data-az-app-dialog]');
  return {
    ...page, fake, fs, capabilities, notices, sounds, opened, dialog,
    find:(selector) => page.container.querySelector(selector),
    click:(selector) => { const node = page.container.querySelector(selector); if (!node) throw new Error(`Missing ${selector}`); node.click(); },
    input(selector, value) { const node = page.container.querySelector(selector); node.value = value; node.dispatchEvent(makeEvent('input')); },
    key(selector, key, init) { const event = makeEvent('keydown', { key, ...init }); page.container.querySelector(selector).dispatchEvent(event); return event; },
    async answer(value) { await until(dialog, 'a dialog'); dialog().querySelector(`[data-app-dialog-value="${value}"]`).click(); },
    async name(value) { await until(dialog, 'a prompt'); dialog().querySelector('[data-app-prompt-input]').value = value; dialog().querySelector('[data-app-prompt-form]').dispatchEvent(makeEvent('submit')); },
  };
}
