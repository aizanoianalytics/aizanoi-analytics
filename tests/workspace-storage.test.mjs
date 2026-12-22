/** Executes the real Workspace storage core against an in-memory IndexedDB. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakeIndexedDB, loadWorkspaceTab } from './fixtures/fake-indexeddb.mjs';

const text = (value, type = 'text/plain') => new Blob([value], { type });
async function freshTab() { const fake = createFakeIndexedDB(); return { fake, fs:await loadWorkspaceTab(fake) }; }
const names = async (fs, id) => (await fs.childrenOf(id)).map((node) => node.name).sort();

test('a second tab opening the Workspace while the first saves cannot hide the new file', async () => {
  for (let delay = 0; delay < 12; delay += 1) { // the save lands at every step of the other tab's start-up
    const fake = createFakeIndexedDB();
    const first = await loadWorkspaceTab(fake);
    await first.ensureInitialized();
    fake.raw().get(first.DOCUMENTS_ID).parent = null; // makes the second tab repair (rewrite) Documents
    const second = await loadWorkspaceTab(fake);
    const opening = second.ensureInitialized();
    for (let step = 0; step < delay; step += 1) await new Promise(setImmediate);
    const created = await first.createFile({ name:'note.txt', blob:text('hello') });
    await opening;
    assert.deepEqual((await second.childrenOf(second.DOCUMENTS_ID)).map((node) => node.id), [created.id], `delay ${delay}`);
  }
});

test('files whose folder link was lost, or that sit in a loop, come back instead of staying invisible', async () => {
  const fake = createFakeIndexedDB();
  const node = (id, kind, parent, children = []) => ({ id, kind, name:id, parent, children, createdAt:1, updatedAt:1 });
  fake.seed([
    node('folder-documents', 'folder', 'root', ['missing']),
    node('unlisted', 'file', 'folder-documents'),
    node('orphan', 'file', 'gone-folder'),
    node('a', 'folder', 'b', ['b']), node('b', 'folder', 'a', ['a', 'inside']), node('inside', 'file', 'b'),
  ]);
  const fs = await loadWorkspaceTab(fake);
  const map = await fs.allNodes();
  const reached = new Set();
  const walk = (id) => { assert.equal(reached.has(id), false, `${id} is listed once`); reached.add(id); map.get(id).children.forEach(walk); };
  walk(fs.ROOT_ID); walk(fs.RECYCLE_ID);
  for (const id of ['unlisted', 'orphan', 'a', 'b', 'inside']) assert.ok(reached.has(id), `${id} is reachable`);
  for (const item of map.values()) for (const child of item.children) assert.equal(map.get(child).parent, item.id);
  assert.equal(fs.repairTree(map).size, 0, 'a repaired tree needs no further repair');
});

test('a failed first open or a closed connection does not break the Workspace until reload', async () => {
  const { fake, fs } = await freshTab();
  fake.control.failOpen = new DOMException('blocked', 'UnknownError');
  await assert.rejects(fs.allNodes());
  fake.control.failOpen = null;
  await fs.createFile({ name:'one.txt', blob:text('1') });
  for (const db of [...fake.control.databases.get('aizanoi-workspace').connections]) db.close(); // no event, as Safari does
  assert.deepEqual(await names(fs, fs.DOCUMENTS_ID), ['one.txt']);
  fake.indexedDB.deleteDatabase('aizanoi-workspace');
  assert.deepEqual(await names(fs, fs.DOCUMENTS_ID), []);
});

test('a full disk changes nothing and says so in plain words', async () => {
  const { fake, fs } = await freshTab();
  const file = await fs.createFile({ name:'keep.txt', blob:text('old') });
  fake.control.failPut = (value) => (value.kind === 'file' ? new DOMException('', 'QuotaExceededError') : null);
  await assert.rejects(fs.updateFileContent(file.id, text('new')), (error) => error.code === 'quota' && /storage is full/i.test(error.message));
  await assert.rejects(fs.createFile({ name:'more.txt', blob:text('x') }), /storage is full/i);
  fake.control.failPut = null;
  assert.equal(await (await fs.readFileBlob(file.id)).text(), 'old');
  assert.deepEqual(await names(fs, fs.DOCUMENTS_ID), ['keep.txt']);
});

test('saving over a version another tab wrote is refused until the editor decides', async () => {
  const { fake, fs } = await freshTab();
  const other = await loadWorkspaceTab(fake);
  const file = await fs.createFile({ name:'shared.txt', blob:text('start') });
  const mine = await fs.updateFileContent(file.id, text('mine'), { expectedVersion:file.contentVersion });
  await assert.rejects(other.updateFileContent(file.id, text('theirs'), { expectedVersion:file.contentVersion }), { code:'conflict' });
  assert.equal(await (await fs.readFileBlob(file.id)).text(), 'mine');
  await fs.renameNode(file.id, 'renamed.txt');
  await other.updateFileContent(file.id, text('theirs'), { expectedVersion:mine.contentVersion });
  assert.equal(await (await fs.readFileBlob(file.id)).text(), 'theirs', 'a rename is not a content conflict');
});

test('content is never written into the Recycle Bin or a deleted file', async () => {
  const { fs } = await freshTab();
  const folder = await fs.createFolder({ name:'Project' });
  const file = await fs.createFile({ name:'a.txt', parent:folder.id, blob:text('a') });
  await fs.trashNode(folder.id);
  assert.equal((await fs.locateNode(file.id)).trashed, true);
  await assert.rejects(fs.updateFileContent(file.id, text('b')), { code:'trashed' });
  await assert.rejects(fs.createFile({ name:'b.txt', parent:folder.id, blob:text('b') }), { code:'trashed' });
  await fs.deleteNode(folder.id);
  await assert.rejects(fs.updateFileContent(file.id, text('b')), { code:'missing' });
  assert.equal(await fs.locateNode(file.id), null);
});

test('moving an item to the Recycle Bin twice (two windows) keeps it restorable', async () => {
  const { fs } = await freshTab();
  const folder = await fs.createFolder({ name:'Trip' });
  const file = await fs.createFile({ name:'plan.txt', parent:folder.id, blob:text('plan') });
  await Promise.all([fs.trashNode(file.id), fs.trashNode(file.id)]);
  await fs.trashNode(file.id);
  assert.deepEqual(await names(fs, fs.RECYCLE_ID), ['plan.txt']);
  assert.equal(await fs.restoreNode(file.id), true);
  assert.deepEqual(await names(fs, folder.id), ['plan.txt']);
  assert.equal(await fs.restoreNode(file.id), false);
});

test('restore falls back to Documents when the old folder is itself in the bin or deleted', async () => {
  const { fs } = await freshTab();
  const folder = await fs.createFolder({ name:'Old', parent:fs.ROOT_ID });
  const one = await fs.createFile({ name:'one.txt', parent:folder.id, blob:text('1') });
  const two = await fs.createFile({ name:'two.txt', parent:folder.id, blob:text('2') });
  await fs.trashNode(one.id); await fs.trashNode(two.id); await fs.trashNode(folder.id);
  await fs.restoreNode(one.id);
  await fs.deleteNode(folder.id);
  await fs.restoreNode(two.id);
  assert.deepEqual(await names(fs, fs.DOCUMENTS_ID), ['one.txt', 'two.txt']);
});

test('an item moves to another folder in one step and a folder never into itself', async () => {
  const { fs } = await freshTab();
  const outer = await fs.createFolder({ name:'Outer', parent:fs.ROOT_ID }), inner = await fs.createFolder({ name:'Inner', parent:outer.id });
  const file = await fs.createFile({ name:'a.txt', blob:text('first') });
  await fs.createFile({ name:'a.txt', parent:inner.id, blob:text('taken') });
  const moved = await fs.moveNode(file.id, inner.id);
  assert.equal(moved.name, 'a (2).txt', 'a taken name is numbered, nothing is overwritten');
  assert.deepEqual(await names(fs, inner.id), ['a (2).txt', 'a.txt']);
  assert.deepEqual(await names(fs, fs.DOCUMENTS_ID), []);
  assert.equal(await (await fs.readFileBlob(file.id)).text(), 'first');
  assert.equal((await fs.moveNode(file.id, inner.id)).name, 'a (2).txt', 'moving to the same folder changes nothing');
  await assert.rejects(fs.moveNode(outer.id, inner.id), /into itself/);
  await assert.rejects(fs.moveNode(outer.id, outer.id), /into itself/);
  await assert.rejects(fs.moveNode(fs.DOCUMENTS_ID, outer.id), /belongs to AizanoiOS/);
  await fs.trashNode(inner.id);
  await assert.rejects(fs.moveNode(file.id, fs.DOCUMENTS_ID), /not found/, 'an item in the bin is restored, not moved');
  const other = await fs.createFile({ name:'b.txt', blob:text('b') });
  await assert.rejects(fs.moveNode(other.id, inner.id), /Recycle Bin/);
});

test('names are bounded single-line labels and stay unique inside a folder', async () => {
  const { fs } = await freshTab();
  assert.equal(fs.cleanName('../../etc/passwd'), '..-..-etc-passwd');
  assert.equal(fs.cleanName('photo\u202egnp.exe\n'), 'photo gnp.exe');
  assert.equal(fs.cleanName('  ..  '), 'untitled');
  const long = fs.cleanName(`${'ğ'.repeat(400)}.html`);
  assert.equal(Array.from(long).length, 200); assert.match(long, /ğ\.html$/);
  await fs.createFile({ name:'notes.txt', blob:text('1') });
  assert.equal((await fs.createFile({ name:'Notes.txt', blob:text('2') })).name, 'Notes (2).txt');
  const third = await fs.createFile({ name:'notes.txt', blob:text('3') });
  assert.equal(third.name, 'notes (3).txt');
  await assert.rejects(fs.renameNode(third.id, 'NOTES.txt'), /already exists/);
  assert.equal((await fs.renameNode(third.id, 'Notes (3).txt')).name, 'Notes (3).txt', 'changing only the case is allowed');
  await fs.trashNode(third.id);
  await fs.createFile({ name:'Notes (3).txt', blob:text('4') });
  await fs.restoreNode(third.id);
  assert.equal((await fs.getNode(third.id)).name, 'Notes (3) (2).txt');
});

test('two apps asking for the Editor folder at once share one', async () => {
  const { fake, fs } = await freshTab();
  const other = await loadWorkspaceTab(fake);
  const [a, b, c] = await Promise.all([fs, other, fs].map((tab) => tab.ensureFolder({ name:'Editor', parent:fs.ROOT_ID })));
  assert.equal(a.id, b.id); assert.equal(b.id, c.id);
  assert.equal((await names(fs, fs.ROOT_ID)).filter((name) => name === 'Editor').length, 1);
});

test('change listeners hear this tab and other tabs, and stop after unsubscribing', async () => {
  const { fake, fs } = await freshTab();
  const other = await loadWorkspaceTab(fake);
  let heard = 0;
  const stop = fs.onChange(() => { heard += 1; });
  await fs.createFile({ name:'a', blob:text('a') });
  assert.equal(heard, 1);
  await other.createFile({ name:'b', blob:text('b') });
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  assert.equal(heard, 2);
  await fs.restoreNode('nothing-here');
  assert.equal(heard, 2, 'a mutation that changed nothing is silent');
  stop();
  await fs.createFile({ name:'c', blob:text('c') });
  assert.equal(heard, 2);
});

test('readFileText keeps Turkish legacy text, line endings and refuses binary data', async () => {
  const { fs } = await freshTab();
  const store = async (bytes) => fs.readFileText((await fs.createFile({ name:'t.txt', blob:new Blob([bytes]) })).id);
  assert.deepEqual(await store('ığüşöç\n'), { text:'ığüşöç\n', encoding:'utf-8', eol:'\n', binary:false });
  assert.deepEqual(await store(new Uint8Array([0xfd, 0xf0, 0xfe, 0x0d, 0x0a, 0xdd])), { text:'ığş\nİ', encoding:'windows-1254', eol:'\r\n', binary:false });
  assert.equal((await store(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).text, 'A');
  assert.equal((await store(new Uint8Array([0x89, 0x50, 0x00, 0x01]))).binary, true);
  assert.equal(await fs.readFileText('gone'), null);
});

test('formatSize names gigabytes', async () => {
  const { fs } = await freshTab();
  assert.equal(fs.formatSize(3.5 * 1024 ** 3), '3.5 GB');
});
