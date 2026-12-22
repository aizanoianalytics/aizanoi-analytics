/** Executes the real Files (Workspace) and Recycle Bin apps on the real Workspace core. */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './fixtures/app-harness.mjs';
import { makeEvent, until, wait } from './fixtures/mini-dom.mjs';
import { mount as mountFiles } from '../frontend/js/v3/apps/workspace/src/index.js';
import { mount as mountBin } from '../frontend/js/v3/apps/recycle-bin/src/index.js';

// Tests share one global document, so a window left open would act on the next test's page.
const openWindows = [];
afterEach(() => { for (const close of openWindows.splice(0)) close(); });
const files = async (page, options) => { const close = await mountFiles({ container:page.container, capabilities:page.capabilities, options }); openWindows.push(close); return close; };
const bin = async (page) => { const app = await mountBin({ container:page.container, capabilities:page.capabilities }); openWindows.push(app.cleanup); return app; };
const add = (page, name, extra = {}) => page.fs.createFile({ name, blob:new Blob([name], { type:extra.mime || 'text/plain' }), ...extra });
const listed = (page, attr) => page.container.querySelectorAll(`[${attr}]`).map((node) => node.getAttribute(attr));
const change = (page, selector, list) => { const input = page.find(selector); input.files = list; input.dispatchEvent(makeEvent('change')); };

test('Files follows changes made elsewhere and keeps keyboard focus', async () => {
  const page = await openPage(); const first = await add(page, 'b.txt');
  const close = await files(page, { folderId:page.fs.DOCUMENTS_ID });
  assert.equal(page.find('[data-ws-path]').textContent, 'Workspace / Text');
  page.find(`[data-ws-open="${first.id}"]`).focus();
  const second = await add(page, 'a.txt');
  await until(() => listed(page, 'data-ws-open').length === 2);
  assert.equal(document.activeElement.dataset.wsOpen, first.id);
  await page.fs.trashNode(first.id);
  await until(() => listed(page, 'data-ws-open').length === 1);
  assert.deepEqual(listed(page, 'data-ws-open'), [second.id]);
  assert.notEqual(document.activeElement, document.body, 'focus is not lost with the row');
  close(); await add(page, 'c.txt'); await wait(120);
  assert.equal(listed(page, 'data-ws-open').length, 1, 'a closed window stops listening');
});

test('Files leaves a folder that was recycled elsewhere, so nothing is imported into the bin', async () => {
  const page = await openPage(); const folder = await page.fs.createFolder({ name:'Trip' });
  await files(page, { folderId:folder.id });
  await page.fs.trashNode(folder.id);
  await until(() => page.find('[data-ws-path]').textContent === 'Workspace');
});

test('importing reports what was kept and what was not, and never loses the kept files', async () => {
  const page = await openPage(); await files(page, { folderId:page.fs.DOCUMENTS_ID });
  page.fake.control.failPut = (node) => (node.name === 'big.mp4' ? new DOMException('', 'QuotaExceededError') : null);
  const file = (name) => Object.assign(new Blob([name]), { name });
  change(page, '[data-ws-file-input]', [file('one.txt'), file('big.mp4'), file('one.txt')]);
  await until(() => page.notices.length);
  assert.match(page.notices[0].body, /2 files imported into Workspace \/ Text\. 1 could not be imported: big\.mp4/);
  assert.deepEqual((await page.fs.childrenOf(page.fs.DOCUMENTS_ID)).map((node) => node.name).sort(), ['one (2).txt', 'one.txt']);
});

test('text files without a known type open in Notepad; names and labels are never markup', async () => {
  const page = await openPage(); const note = await add(page, '<img src=x>.md', { mime:'application/octet-stream' });
  await files(page, { folderId:page.fs.DOCUMENTS_ID });
  assert.equal(page.container.querySelectorAll('.az-workspace-item img').length, 0);
  page.click(`[data-ws-open="${note.id}"]`);
  await until(() => page.opened.length);
  assert.deepEqual(page.opened, [{ id:'notepad', options:{ fileId:note.id } }]);
});

test('restore needs an explicit confirmation', async () => {
  const page = await openPage(); let imported = 0; page.capabilities.filesystem.importBackup = async () => { imported += 1; return { nodeCount:5 }; };
  await files(page);
  for (const [choice, expected] of [['cancel', 0], ['ok', 1]]) {
    change(page, '[data-ws-backup-input]', [Object.assign(new Blob(['{}']), { name:'b.json' })]);
    await page.answer(choice); await wait(20); assert.equal(imported, expected, choice);
  }
});

test('the action menu survives a redraw behind it and recycling reports the item', async () => {
  const page = await openPage(); const file = await add(page, 'x.txt'); const close = await files(page, { folderId:page.fs.DOCUMENTS_ID });
  page.click(`[data-ws-menu="${file.id}"]`);
  await until(() => document.querySelector('[data-ws-actionmenu]'));
  await add(page, 'y.txt'); await until(() => listed(page, 'data-ws-open').length === 2);
  document.dispatchEvent(makeEvent('keydown', { key:'Escape' })); await wait(10);
  assert.equal(document.activeElement.dataset.wsMenu, file.id, 'focus returns to the redrawn button');
  page.click(`[data-ws-menu="${file.id}"]`); await until(() => document.querySelector('[data-ws-act="trash"]'));
  document.querySelector('[data-ws-act="trash"]').click();
  await until(() => page.notices.length); assert.match(page.notices[0].body, /x\.txt moved to the Recycle Bin/);
  await wait(100); close();
  assert.equal(document.listenerCount() + page.container.listenerCount(), 0);
});

test('Recycle Bin shows new items, says where a file went and when it was already gone', async () => {
  const page = await openPage(); const folder = await page.fs.createFolder({ name:'Trip' });
  const one = await add(page, 'one.txt', { parent:folder.id }), two = await add(page, 'two.txt');
  await page.fs.trashNode(one.id); const app = await bin(page);
  await page.fs.trashNode(two.id); await until(() => listed(page, 'data-bin-restore').length === 2);
  page.click(`[data-bin-restore="${one.id}"]`);
  await until(() => page.find('[data-bin-status]').textContent === 'one.txt restored to Workspace / Text / Trip.');
  const button = page.find(`[data-bin-restore="${two.id}"]`);
  await page.fs.deleteNode(two.id); button.click();
  await until(() => page.notices.length); assert.match(page.notices[0].body, /no longer in the Recycle Bin/);
  await until(() => listed(page, 'data-bin-restore').length === 0);
  app.cleanup(); assert.equal(page.container.listenerCount(), 0);
});

test('Recycle Bin deletes only after confirmation', async () => {
  const page = await openPage(); const file = await add(page, 'one.txt'); await page.fs.trashNode(file.id); await bin(page);
  page.click(`[data-bin-delete="${file.id}"]`); await page.answer('cancel'); await wait(20);
  assert.ok(await page.fs.getNode(file.id));
  page.click('[data-bin-empty]'); await page.answer('ok');
  await until(async () => !(await page.fs.getNode(file.id)));
});

test('Files moves an item to a folder picked from every place it may go', async () => {
  const page = await openPage(); const file = await add(page, 'plan.txt');
  const trips = await page.fs.createFolder({ name:'Trips', parent:page.fs.ROOT_ID }), rome = await page.fs.createFolder({ name:'Rome', parent:trips.id });
  await files(page, { folderId:page.fs.DOCUMENTS_ID });
  page.click(`[data-ws-menu="${file.id}"]`); await until(() => document.querySelector('[data-ws-act="move"]'));
  document.querySelector('[data-ws-act="move"]').click();
  await until(() => document.querySelector('[data-ws-target]'));
  const targets = document.querySelectorAll('[data-ws-target]').map((node) => node.textContent);
  assert.ok(targets.includes('Workspace') && targets.includes('Trips / Rome'), String(targets));
  assert.ok(!targets.includes('Text') && !targets.some((name) => /Recycle/.test(name)), 'not where it already is, not the bin');
  document.querySelector(`[data-ws-target="${rome.id}"]`).click();
  await until(() => page.notices.length);
  assert.equal(page.notices[0].body, 'plan.txt moved to Trips / Rome.');
  assert.deepEqual((await page.fs.childrenOf(rome.id)).map((node) => node.name), ['plan.txt']);
  await until(() => listed(page, 'data-ws-open').length === 0);
});
