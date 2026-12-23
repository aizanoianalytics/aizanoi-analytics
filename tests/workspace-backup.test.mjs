/** Executes the real backup/restore code against an in-memory IndexedDB. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakeIndexedDB } from './fixtures/fake-indexeddb.mjs';

const fake = createFakeIndexedDB();
globalThis.indexedDB = fake.indexedDB;
const fs = await import('../frontend/js/v3/workspace/fs.js');
const backup = await import('../frontend/js/v3/workspace/backup.js');
const reset = () => { fake.control.failPut = null; fake.indexedDB.deleteDatabase('aizanoi-workspace'); };
const importJson = (value) => backup.importWorkspaceBackup(new Blob([typeof value === 'string' ? value : JSON.stringify(value)]));
const snapshot = async () => [...(await fs.allNodes()).values()].map((node) => `${node.id}|${node.name}|${node.parent}|${node.size}`).sort();
const exported = async () => JSON.parse(await (await backup.exportWorkspaceBackup()).text());

test('round trip keeps every byte, folder and recycled item', async () => {
  reset();
  const folder = await fs.createFolder({ name:'Ğüzel "proje"' });
  const bytes = new Uint8Array(2 * 1024 * 1024 + 7).map((_, index) => (index * 31) % 251);
  const big = await fs.createFile({ name:'big.bin', parent:folder.id, blob:new Blob([bytes], { type:'application/x-test' }) });
  const empty = await fs.createFile({ name:'empty.txt', blob:new Blob([], { type:'text/plain' }) });
  const gone = await fs.createFile({ name:'binned.txt', parent:folder.id, blob:new Blob(['b']) });
  await fs.trashNode(gone.id);
  const archive = await backup.exportWorkspaceBackup();
  assert.equal(archive.type, 'application/json');
  const before = await snapshot();
  reset();
  await fs.createFile({ name:'later.txt', blob:new Blob(['x']) });
  const result = await backup.importWorkspaceBackup(archive);
  assert.deepEqual(await snapshot(), before);
  assert.equal(result.nodeCount, before.length);
  const restored = await fs.getNode(big.id);
  assert.equal(restored.mime, 'application/x-test');
  assert.deepEqual(new Uint8Array(await restored.blob.arrayBuffer()), bytes);
  assert.equal((await fs.readFileBlob(empty.id)).size, 0);
  assert.equal(await fs.restoreNode(gone.id), true);
  assert.equal((await fs.getNode(gone.id)).parent, folder.id);
});

test('one unreadable file is reported and does not block the backup of the rest', async () => {
  reset();
  await fs.createFile({ name:'good.txt', blob:new Blob(['good']) });
  const bad = await fs.createFile({ name:'bad.jpg', blob:new Blob(['bad']) });
  const slice = Blob.prototype.slice;
  Blob.prototype.slice = function patched(...args) { if (this.size === 3) throw new DOMException('gone', 'NotReadableError'); return slice.apply(this, args); };
  let unreadable = null;
  let archive;
  try { archive = await backup.exportWorkspaceBackup({ onUnreadable:(list) => { unreadable = list; } }); }
  finally { Blob.prototype.slice = slice; }
  assert.deepEqual(unreadable, ['bad.jpg']);
  await backup.importWorkspaceBackup(archive);
  assert.equal(await fs.readFileBlob(bad.id), null);
  assert.deepEqual((await fs.childrenOf(fs.DOCUMENTS_ID)).map((node) => node.name).sort(), ['bad.jpg', 'good.txt']);
});

test('an export too large to ever be restored is refused with a way forward', async () => {
  reset();
  const file = await fs.createFile({ name:'film.mp4', blob:new Blob(['x']) });
  const size = Object.getOwnPropertyDescriptor(Blob.prototype, 'size');
  Object.defineProperty(Blob.prototype, 'size', { configurable:true, get() { return 400 * 1024 * 1024; } });
  try { await assert.rejects(backup.exportWorkspaceBackup(), /too much for one backup file[\s\S]*Download and remove the largest files/); }
  finally { Object.defineProperty(Blob.prototype, 'size', size); }
  assert.ok(await fs.getNode(file.id));
});

test('damaged or foreign files are rejected and leave the Workspace untouched', async () => {
  reset();
  await fs.createFile({ name:'mine.txt', blob:new Blob(['mine']) });
  const before = await snapshot();
  const good = await exported();
  const variants = {
    'not json':'{"schema":', 'array':[], 'null':'null',
    'future version':{ ...good, version:2 },
    'no nodes':{ ...good, nodes:[] },
    'missing system folder':{ ...good, nodes:good.nodes.filter((node) => node.id !== fs.MUSIC_ID) },
    'duplicate id':{ ...good, nodes:[...good.nodes, good.nodes[0]] },
    'bad kind':{ ...good, nodes:[...good.nodes, { id:'x', kind:'link', parent:fs.DOCUMENTS_ID }] },
    'bad base64':{ ...good, nodes:good.nodes.map((node) => (node.blob ? { ...node, blob:{ type:'', base64:'***' } } : node)) },
    'two parents':{ ...good, nodes:good.nodes.map((node) => (node.id === fs.PICTURES_ID ? { ...node, children:good.nodes.find((item) => item.kind === 'file') ? [good.nodes.find((item) => item.kind === 'file').id] : [] } : node)) },
  };
  for (const [name, value] of Object.entries(variants)) {
    await assert.rejects(importJson(value), undefined, name);
    assert.deepEqual(await snapshot(), before, name);
  }
});

test('a write failure in the middle of a restore rolls everything back', async () => {
  reset();
  await fs.createFile({ name:'mine.txt', blob:new Blob(['mine']) });
  const archive = await backup.exportWorkspaceBackup();
  await fs.createFile({ name:'newer.txt', blob:new Blob(['newer']) });
  const before = await snapshot();
  let writes = 0;
  fake.control.failPut = () => ((writes += 1) > 3 ? new DOMException('', 'QuotaExceededError') : null);
  await assert.rejects(backup.importWorkspaceBackup(archive), { code:'quota' });
  fake.control.failPut = null;
  assert.deepEqual(await snapshot(), before);
});

test('restore repairs lost links, loops and hostile records instead of hiding files', async () => {
  reset();
  const good = await exported();
  const file = (id, parent, extra = {}) => ({ id, kind:'file', name:id, parent, children:[], blob:{ type:'text/plain', base64:'QQ==' }, ...extra });
  const nodes = [
    ...good.nodes.map((node) => (node.id === fs.DOCUMENTS_ID ? { ...node, children:['nowhere'] } : node)),
    file('unlisted', fs.DOCUMENTS_ID), file('lost', 'deleted-folder'),
    { id:'loop-a', kind:'folder', name:'A', parent:'loop-b', children:['loop-b'] },
    { id:'loop-b', kind:'folder', name:'B', parent:'loop-a', children:['loop-a'] },
    file('__proto__', fs.DOCUMENTS_ID, { name:'evil/../name', polluted:true }),
  ];
  const text = JSON.stringify({ ...good, nodes }).replace('"schema"', '"__proto__":{"polluted":true},"schema"');
  await importJson(text);
  assert.equal({}.polluted, undefined);
  const map = await fs.allNodes();
  assert.equal(map.get(fs.DOCUMENTS_ID).parent, fs.ROOT_ID);
  assert.equal(map.get('__proto__').name, 'evil-..-name');
  assert.equal('polluted' in map.get('__proto__'), false);
  for (const id of ['unlisted', 'lost', 'loop-a', '__proto__']) {
    const { folders, trashed } = await fs.locateNode(id);
    assert.equal(folders[0].id, fs.ROOT_ID, `${id} is reachable`); assert.equal(trashed, false);
  }
  assert.equal(await (await fs.readFileBlob('unlisted')).text(), 'A');
});

test('an editor still showing the pre-restore text is asked before it overwrites the restored file', async () => {
  reset();
  const created = await fs.createFile({ name:'note.txt', blob:new Blob(['v1']) });
  const archive = await backup.exportWorkspaceBackup();
  await backup.importWorkspaceBackup(archive);
  await assert.rejects(fs.updateFileContent(created.id, new Blob(['v2']), { expectedVersion:created.contentVersion }), { code:'conflict' });
});
