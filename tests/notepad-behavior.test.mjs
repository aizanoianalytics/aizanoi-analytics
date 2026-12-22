/** Executes the real Notepad on the real Workspace core. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './fixtures/app-harness.mjs';
import { makeEvent, until, wait } from './fixtures/mini-dom.mjs';
import { mount } from '../frontend/js/v3/apps/notepad/src/index.js';

const TEXT = '[data-note-text]', STATUS = '[data-note-status]';
const start = (page, options) => mount({ container:page.container, capabilities:page.capabilities, options });
const add = (page, name, body, extra = {}) => page.fs.createFile({ name, blob:new Blob([body], { type:'text/plain' }), mime:'text/plain', ...extra });
const content = async (page, id) => (await page.fs.readFileBlob(id)).text();
const saved = (page) => until(() => /^Saved/.test(page.find(STATUS).textContent), 'saved status');

test('Ctrl+S saves a new note, later saves reuse the file and typing marks it unsaved', async () => {
  const page = await openPage(); const app = await start(page);
  assert.equal(page.find(STATUS).textContent, 'New document');
  page.input(TEXT, 'merhaba');
  const event = page.key(TEXT, 's', { ctrlKey:true });
  assert.equal(event.defaultPrevented, true, 'the browser "save page" window must not open');
  await page.name('Günlük.txt'); await saved(page);
  const [file] = await page.fs.childrenOf(page.fs.DOCUMENTS_ID);
  page.input(TEXT, 'merhaba dünya');
  assert.equal(page.find(STATUS).textContent, 'Unsaved changes');
  page.click('[data-note-action="save"]'); await saved(page);
  assert.equal(await content(page, file.id), 'merhaba dünya');
  assert.equal((await page.fs.childrenOf(page.fs.DOCUMENTS_ID)).length, 1);
  assert.equal(await app.beforeClose(), true);
});

test('saving a note whose file was deleted or recycled asks for a new file instead of doing nothing', async () => {
  for (const remove of ['trashNode', 'deleteNode']) {
    const page = await openPage(); const file = await add(page, 'plan.txt', 'old');
    await start(page, { fileId:file.id });
    page.input(TEXT, 'important');
    await page.fs[remove](file.id);
    page.click('[data-note-action="save"]');
    await until(page.dialog); assert.match(page.dialog().textContent, remove === 'trashNode' ? /Recycle Bin/ : /was deleted/);
    await page.name('plan.txt'); await saved(page);
    const [again] = await page.fs.childrenOf(page.fs.DOCUMENTS_ID);
    assert.equal(await content(page, again.id), 'important');
  }
});

test('a version saved in another tab is not overwritten silently', async () => {
  for (const [choice, expected] of [['cancel', ['theirs']], ['secondary', ['mine', 'theirs']], ['ok', ['mine']]]) {
    const page = await openPage(); const file = await add(page, 'shared.txt', 'start');
    await start(page, { fileId:file.id });
    page.input(TEXT, 'mine');
    await page.fs.updateFileContent(file.id, new Blob(['theirs']));
    page.click('[data-note-action="save"]');
    await page.answer(choice);
    await (choice === 'cancel' ? wait(30) : saved(page));
    const files = await page.fs.childrenOf(page.fs.DOCUMENTS_ID);
    assert.deepEqual((await Promise.all(files.map((node) => content(page, node.id)))).sort(), expected, choice);
    if (choice === 'cancel') assert.equal(page.find(STATUS).textContent, 'Unsaved changes');
  }
});

test('"Save as" with a taken name offers replace or keep both', async () => {
  const page = await openPage(); const file = await add(page, 'a.txt', 'first');
  await start(page); page.input(TEXT, 'second');
  page.click('[data-note-action="saveas"]'); await page.name('A.txt'); await page.answer('secondary'); await saved(page);
  assert.equal(await content(page, file.id), 'first');
  page.input(TEXT, 'third');
  page.click('[data-note-action="saveas"]'); await page.name('a.txt'); await page.answer('ok'); await saved(page);
  assert.equal(await content(page, file.id), 'third');
});

test('a full disk while closing is explained and keeps the window and text', async () => {
  const page = await openPage(); const file = await add(page, 'a.txt', 'x');
  const app = await start(page, { fileId:file.id }); page.input(TEXT, 'long text');
  page.fake.control.failPut = () => new DOMException('', 'QuotaExceededError');
  const closing = app.beforeClose(); await page.answer('ok');
  assert.equal(await closing, false);
  assert.match(page.notices.at(-1).body, /storage is full/i); assert.equal(page.notices.at(-1).kind, 'error');
  assert.equal(page.find(TEXT).value, 'long text');
});

test('unsaved text survives a reload, and is dropped after Discard', async () => {
  const page = await openPage(); const file = await add(page, 'draft.txt', 'on disk');
  await start(page, { fileId:file.id }); page.input(TEXT, 'typed but not saved');
  assert.equal(page.window.dispatchEvent(makeEvent('beforeunload')), false, 'leaving asks first');

  const again = await openPage({ fake:page.fake, storage:sessionStorage }); const app = await start(again);
  assert.equal(again.find(TEXT).value, 'typed but not saved');
  assert.equal(again.find(STATUS).textContent, 'Recovered unsaved text');
  again.click('[data-note-action="save"]'); await saved(again);
  assert.equal(await content(again, file.id), 'typed but not saved', 'it still belongs to its file');
  again.input(TEXT, 'never mind');
  const closing = app.beforeClose(); await again.answer('secondary'); assert.equal(await closing, true); app.cleanup();
  const third = await openPage({ fake:page.fake, storage:sessionStorage }); await start(third);
  assert.equal(third.find(TEXT).value, '');
});

test('opening a file over recovered text asks before replacing it', async () => {
  const page = await openPage(); await start(page); page.input(TEXT, 'recovered'); page.window.dispatchEvent(makeEvent('pagehide'));
  const again = await openPage({ fake:page.fake, storage:sessionStorage }); const file = await add(again, 'other.txt', 'other');
  await start(again, { fileId:file.id });
  await again.answer('cancel'); await wait(20);
  assert.equal(again.find(TEXT).value, 'recovered');
});

test('file type, line endings and Turkish legacy encoding survive open and save', async () => {
  const page = await openPage();
  const json = await page.fs.createFile({ name:'data.json', blob:new Blob(['{\r\n}\r\n']), mime:'application/json' });
  await start(page, { fileId:json.id });
  assert.equal(page.find(TEXT).value, '{\n}\n'); assert.equal(page.find(STATUS).textContent.startsWith('Saved'), true, 'opening alone does not change the file');
  page.input(TEXT, '{\n"a":1\n}\n'); page.click('[data-note-action="save"]'); await saved(page);
  assert.equal(await content(page, json.id), '{\r\n"a":1\r\n}\r\n');
  assert.equal((await page.fs.getNode(json.id)).mime, 'application/json');

  const legacy = await page.fs.createFile({ name:'eski.txt', blob:new Blob([new Uint8Array([0xfd, 0xfe, 0xf0])]), mime:'text/plain' });
  const other = await openPage({ fake:page.fake }); await start(other, { fileId:legacy.id });
  assert.equal(other.find(TEXT).value, 'ışğ'); assert.match(other.notices[0].body, /UTF-8/);
});

test('missing and binary files give a reason instead of an empty or broken editor', async () => {
  const page = await openPage(); await start(page, { fileId:'gone' });
  assert.match(page.notices[0].body, /can no longer be read/);
  const png = await page.fs.createFile({ name:'x.txt', blob:new Blob([new Uint8Array([1, 0, 2])]) });
  const other = await openPage({ fake:page.fake }); const app = await start(other); app.onOpen({ fileId:png.id });
  await until(() => other.notices.length); assert.match(other.notices[0].body, /not a text file/);
});

test('New asks about unsaved text, then starts an empty untitled note', async () => {
  const page = await openPage(); await start(page); page.input(TEXT, 'x');
  page.click('[data-note-action="new"]'); await page.answer('secondary');
  await until(() => page.find(TEXT).value === '');
  assert.equal(page.find(STATUS).textContent, 'New document');
});

test('closing removes every listener and releases download addresses', async () => {
  const page = await openPage(); const app = await start(page);
  page.input(TEXT, 'x'); page.click('[data-note-action="download"]');
  assert.equal(page.revoked.length, 0, 'the address must outlive the click');
  app.cleanup();
  assert.deepEqual(page.revoked, page.created);
  assert.equal(page.container.listenerCount() + page.window.listenerCount() + page.document.listenerCount(), 0);
});
