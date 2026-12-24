/**
 * Aizanoi Workspace — IndexedDB virtual file system core.
 *
 * Files are local to this browser. Logical mutations that touch a node and its
 * parent/bin now execute in one read-write IndexedDB transaction so concurrent
 * imports, or a second tab, cannot lose children references or leave
 * half-finished moves.
 */
import { decodeText } from './text.js';

const DB_NAME = 'aizanoi-workspace';
const DB_VERSION = 2;
const STORE = 'files';

export const ROOT_ID = 'root';
export const DOCUMENTS_ID = 'folder-documents';
export const PICTURES_ID = 'folder-pictures';
export const MUSIC_ID = 'folder-music';
export const RECYCLE_ID = 'folder-recycle';

const SPECIAL_FOLDERS = [
  { id: ROOT_ID, name: 'Workspace', parent: null, children: [DOCUMENTS_ID, PICTURES_ID, MUSIC_ID] },
  { id: DOCUMENTS_ID, name: 'Documents', parent: ROOT_ID, children: [] },
  { id: PICTURES_ID, name: 'Pictures', parent: ROOT_ID, children: [] },
  { id: MUSIC_ID, name: 'Music', parent: ROOT_ID, children: [] },
  { id: RECYCLE_ID, name: 'Recycle Bin', parent: null, children: [] },
];

const LOCKED_IDS = new Set(SPECIAL_FOLDERS.map((folder) => folder.id));
const MAX_NAME_LENGTH = 200;
let dbPromise = null;
let initPromise = null;

/** Errors callers can branch on: `missing`, `trashed`, `conflict`, `quota`. */
function workspaceError(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.name = 'WorkspaceError';
  error.code = code;
  return error;
}

function explainStorageError(error) {
  if (error?.name !== 'QuotaExceededError') return error;
  return workspaceError('quota', 'Browser storage is full, so nothing was changed. Empty the Recycle Bin or delete large files, then try again.', error);
}

function forgetConnection(connection) {
  if (connection && dbPromise !== connection) return;
  dbPromise = null;
  initPromise = null;
}

function openDb() {
  if (dbPromise) return dbPromise;
  const connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath:'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgrades/deletes the database, or the browser drops the connection
      // (site data cleared): reopen on next use instead of failing until a page reload.
      db.onversionchange = () => { db.close(); forgetConnection(connection); };
      db.onclose = () => forgetConnection(connection);
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('This browser is not letting AizanoiOS store files.'));
  });
  dbPromise = connection;
  // A failed open must stay retryable.
  connection.catch(() => forgetConnection(connection));
  return connection;
}

/** Run `work(store)` synchronously inside one transaction; settle only when it has committed or rolled back. */
function runTransaction(db, mode, work) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    let result;
    let failure = null;
    const fail = (error) => {
      failure ||= error;
      try { transaction.abort(); } catch (_) {}
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(explainStorageError(failure || transaction.error || new Error('The change could not be saved.')));
    try { work(transaction.objectStore(STORE), { fail, done:(value) => { result = value; } }); }
    catch (error) { fail(error); }
  });
}

/** One retry covers a connection that was closed between two calls. */
async function transact(mode, work) {
  try { return await runTransaction(await openDb(), mode, work); }
  catch (error) {
    if (error?.name !== 'InvalidStateError') throw error;
    forgetConnection();
    await ensureInitialized();
    return runTransaction(await openDb(), mode, work);
  }
}

const listeners = new Set();
let channel;
function changeChannel() {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(DB_NAME) : null;
    if (channel) channel.onmessage = notifyListeners;
    channel?.unref?.();
  }
  return channel;
}
function notifyListeners() {
  for (const listener of [...listeners]) { try { listener(); } catch (error) { console.error('Workspace change listener failed.', error); } }
}
function announceChange() {
  try { changeChannel()?.postMessage('changed'); } catch (_) {}
  notifyListeners();
}

/** Be told after any committed Workspace change, from this tab or another one. @returns unsubscribe */
export function onChange(listener) {
  changeChannel();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Replace every stored node atomically: either all of `nodes` (as one valid tree) is stored or nothing changes. */
export async function replaceAllNodes(nodes) {
  const map = new Map(nodes.map((node) => [node.id, node]));
  repairTree(map);
  await transact('readwrite', (store) => {
    store.clear();
    for (const node of map.values()) store.put(node);
  });
  announceChange();
}

/** Serialize a complete logical mutation inside one read-write transaction. */
async function mutateNodes(mutator) {
  await ensureInitialized();
  let changed = false;
  const result = await transact('readwrite', (store, { fail, done }) => {
    changed = false;
    store.getAll().onsuccess = (event) => {
      try {
        const map = new Map((event.target.result || []).map((node) => [node.id, node]));
        done(mutator(map, {
          put: (node) => { changed = true; store.put(node); },
          delete: (id) => { changed = true; store.delete(id); },
        }));
      } catch (error) { fail(error); }
    };
  });
  if (changed) announceChange();
  return result;
}

export function newId(prefix = 'f') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function childrenByParent(map) {
  const result = new Map();
  for (const node of map.values()) {
    if (!node.parent) continue;
    if (result.has(node.parent)) result.get(node.parent).push(node.id);
    else result.set(node.parent, [node.id]);
  }
  return result;
}

/**
 * Bring a node map back to one consistent tree and return the nodes that changed. `parent` is the authority:
 * every item ends up listed exactly once, under an existing folder that leads to the Workspace root or the
 * Recycle Bin. An item whose folder is gone, or that sits in a loop, moves to Documents instead of vanishing.
 */
export function repairTree(map) {
  const changed = new Set();
  const isFolder = (id) => map.get(id)?.kind === 'folder';

  for (const spec of SPECIAL_FOLDERS) {
    let current = map.get(spec.id);
    if (!current) {
      current = { id:spec.id, kind:'folder', name:spec.name, parent:spec.parent, children:[...spec.children], createdAt:0, updatedAt:0 };
      map.set(spec.id, current);
      changed.add(current);
    }
    if (current.kind !== 'folder') { current.kind = 'folder'; changed.add(current); }
    if (current.parent !== spec.parent) { current.parent = spec.parent; changed.add(current); }
    if (!Array.isArray(current.children)) { current.children = []; changed.add(current); }
    if (spec.id === ROOT_ID) {
      const userExtras = current.children.filter((id) => !spec.children.includes(id));
      const repaired = [...new Set([...spec.children, ...userExtras])];
      if (JSON.stringify(current.children) !== JSON.stringify(repaired)) { current.children = repaired; changed.add(current); }
    }
  }

  // Adopt children whose own parent is unusable, then settle on `parent` as the single truth.
  for (const folder of map.values()) {
    if (folder.kind !== 'folder') continue;
    for (const childId of folder.children || []) {
      const child = map.get(childId);
      if (child && !LOCKED_IDS.has(childId) && child !== folder && !isFolder(child.parent)) { child.parent = folder.id; changed.add(child); }
    }
  }
  for (const node of map.values()) {
    if (!LOCKED_IDS.has(node.id) && !isFolder(node.parent)) { node.parent = DOCUMENTS_ID; changed.add(node); }
  }

  const reachable = new Set();
  const childIds = childrenByParent(map);
  const walk = (start) => {
    const queue = [start];
    while (queue.length) {
      const id = queue.pop();
      if (reachable.has(id)) continue;
      reachable.add(id);
      queue.push(...(childIds.get(id) || []));
    }
  };
  walk(ROOT_ID); walk(RECYCLE_ID);
  for (const node of map.values()) {
    if (reachable.has(node.id)) continue;
    let cursor = node; // climb into the loop, then break it at that folder
    const seen = new Set();
    while (!seen.has(cursor.id)) { seen.add(cursor.id); cursor = map.get(cursor.parent); }
    cursor.parent = DOCUMENTS_ID;
    changed.add(cursor);
    walk(cursor.id);
  }

  const membership = childrenByParent(map);
  for (const node of map.values()) {
    if (node.kind !== 'folder') continue;
    const expected = new Set(membership.get(node.id) || []);
    const listed = new Set((node.children || []).filter((id) => expected.has(id)));
    const repaired = [...listed, ...[...expected].filter((id) => !listed.has(id))];
    if (JSON.stringify(node.children) !== JSON.stringify(repaired)) { node.children = repaired; changed.add(node); }
  }
  return changed;
}

export async function ensureInitialized() {
  if (initPromise) return initPromise;
  // Read and repair in one transaction: two transactions let a second tab add a file in between,
  // and the stale folder written back here would then drop it from view.
  const pending = openDb().then((db) => runTransaction(db, 'readwrite', (store, { fail }) => {
    store.getAll().onsuccess = (event) => {
      try {
        const map = new Map((event.target.result || []).map((node) => [node.id, node]));
        for (const node of repairTree(map)) store.put(node);
      } catch (error) { fail(error); }
    };
  }));
  initPromise = pending;
  pending.catch(() => { if (initPromise === pending) initPromise = null; });
  return pending;
}

function read(work) {
  let request;
  return transact('readonly', (store, { done }) => {
    request = work(store);
    request.onsuccess = () => done(request.result);
  });
}

export async function allNodes() {
  await ensureInitialized();
  const nodes = await read((store) => store.getAll());
  return new Map(nodes.map((node) => [node.id, node]));
}

export async function getNode(id) {
  await ensureInitialized();
  if (!id) return null;
  return read((store) => store.get(id));
}

export async function childrenOf(id) {
  const map = await allNodes();
  const parent = map.get(id);
  if (!parent || !Array.isArray(parent.children)) return [];
  return parent.children.map((childId) => map.get(childId)).filter(Boolean);
}

/** A name is a label, never a path: keep it one visible, bounded line that is safe as a download name. */
export function cleanName(value, fallback = 'untitled') {
  const name = String(value ?? '')
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/[\\/]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name || /^\.+$/.test(name)) return fallback;
  const letters = Array.from(name);
  if (letters.length <= MAX_NAME_LENGTH) return name;
  const { stem, extension } = splitName(name);
  const tail = Array.from(extension);
  return Array.from(stem).slice(0, MAX_NAME_LENGTH - tail.length).join('').trim() + extension;
}

function splitName(name) {
  const match = /^(.+?)(\.[^.\s]{1,16})$/s.exec(name);
  return match ? { stem:match[1], extension:match[2] } : { stem:name, extension:'' };
}

const nameKey = (name) => String(name || '').trim().toLocaleLowerCase('en');

function siblingNamed(map, parentNode, name, exceptId = null) {
  return (parentNode.children || []).map((id) => map.get(id)).find((node) => node && node.id !== exceptId && nameKey(node.name) === nameKey(name)) || null;
}

/** "notes.txt" becomes "notes (2).txt" when the folder already has one, so two items never look the same. */
function availableName(map, parentNode, name, { exceptId = null, folder = false } = {}) {
  if (!siblingNamed(map, parentNode, name, exceptId)) return name;
  const { stem, extension } = folder ? { stem:name, extension:'' } : splitName(name);
  for (let count = 2; ; count += 1) {
    const suffix = ` (${count})${extension}`;
    const prefix = Array.from(stem).slice(0, MAX_NAME_LENGTH - Array.from(suffix).length).join('').trimEnd();
    const candidate = `${prefix}${suffix}`;
    if (!siblingNamed(map, parentNode, candidate, exceptId)) return candidate;
  }
}

function targetFolder(map, id) {
  const parentNode = map.get(id);
  if (!parentNode || parentNode.kind !== 'folder') throw workspaceError('missing', 'That folder no longer exists.');
  if (isTrashed(map, parentNode)) throw workspaceError('trashed', 'This folder is in the Recycle Bin. Restore it before adding files.');
  return parentNode;
}

function attach(map, ops, parentNode, node) {
  parentNode.children = [...new Set([...(parentNode.children || []), node.id])];
  parentNode.updatedAt = Date.now();
  map.set(node.id, node);
  ops.put(node);
  ops.put(parentNode);
  return node;
}

function addFolder(map, ops, parentNode, name) {
  const now = Date.now();
  return attach(map, ops, parentNode, {
    id:newId('folder'), kind:'folder', name:availableName(map, parentNode, cleanName(name, 'New folder'), { folder:true }), parent:parentNode.id,
    children:[], createdAt:now, updatedAt:now,
  });
}

export async function createFile({ name, parent, blob, mime }) {
  return mutateNodes((map, ops) => {
    const parentNode = targetFolder(map, parent || DOCUMENTS_ID);
    const now = Date.now();
    return attach(map, ops, parentNode, {
      id:newId('file'), kind:'file', name:availableName(map, parentNode, cleanName(name)), parent:parentNode.id,
      children:[], mime:mime || blob?.type || 'application/octet-stream', size:blob?.size || 0,
      blob:blob || null, contentVersion:newId('v'), createdAt:now, updatedAt:now,
    });
  });
}

export async function createFolder({ name, parent }) {
  return mutateNodes((map, ops) => addFolder(map, ops, targetFolder(map, parent || DOCUMENTS_ID), name));
}

/** Return the folder with this name, creating it only if needed; atomic, so two apps or tabs never create two. */
export async function ensureFolder({ name, parent }) {
  return mutateNodes((map, ops) => {
    const parentNode = targetFolder(map, parent || DOCUMENTS_ID);
    const existing = (parentNode.children || []).map((id) => map.get(id)).find((node) => node?.kind === 'folder' && nameKey(node.name) === nameKey(name));
    return existing || addFolder(map, ops, parentNode, name);
  });
}

export async function renameNode(id, name) {
  return mutateNodes((map, ops) => {
    const node = map.get(id);
    if (!node) throw workspaceError('missing', 'Item not found');
    if (LOCKED_IDS.has(node.id)) throw new Error('This folder belongs to AizanoiOS and cannot be renamed.');
    const next = cleanName(name, node.name);
    const parentNode = map.get(node.parent);
    if (parentNode && siblingNamed(map, parentNode, next, node.id)) throw new Error(`An item named "${next}" already exists in this folder.`);
    node.name = next;
    node.updatedAt = Date.now();
    ops.put(node);
    return node;
  });
}

/**
 * Replace a file's content. Pass the `contentVersion` the editor loaded as `expectedVersion` to be refused
 * (`code: 'conflict'`) when another window or tab saved in the meantime, instead of silently overwriting it.
 */
export async function updateFileContent(id, blob, { expectedVersion } = {}) {
  return mutateNodes((map, ops) => {
    const node = map.get(id);
    if (!node || node.kind !== 'file') throw workspaceError('missing', 'File not found. It may have been deleted.');
    if (isTrashed(map, node)) throw workspaceError('trashed', 'This file is in the Recycle Bin. Restore it or save under a new name.');
    if (expectedVersion !== undefined && (node.contentVersion ?? null) !== expectedVersion) {
      throw workspaceError('conflict', 'This file was changed in another window or tab.');
    }
    node.blob = blob;
    node.size = blob?.size || 0;
    node.mime = blob?.type || node.mime;
    node.contentVersion = newId('v');
    node.updatedAt = Date.now();
    ops.put(node);
    return node;
  });
}

function ancestors(map, node) {
  const trail = [];
  const seen = new Set([node.id]);
  let cursor = map.get(node.parent);
  while (cursor && !seen.has(cursor.id)) { seen.add(cursor.id); trail.unshift(cursor); cursor = map.get(cursor.parent); }
  return trail;
}

function isTrashed(map, node) {
  return node.id === RECYCLE_ID || ancestors(map, node).some((folder) => folder.id === RECYCLE_ID);
}

/** @returns {Promise<{ node:object, folders:object[], trashed:boolean }|null>} the item and its folders, outermost first. */
export async function locateNode(id) {
  const map = await allNodes();
  const node = map.get(id);
  return node ? { node, folders:ancestors(map, node), trashed:isTrashed(map, node) } : null;
}

/** Decoded text of a file (see text.js), or null when the file or its content is gone. */
export async function readFileText(id) {
  const blob = await readFileBlob(id);
  return blob ? decodeText(await blob.arrayBuffer()) : null;
}

export async function readFileBlob(id) {
  const node = await getNode(id);
  return node?.kind === 'file' ? (node.blob || null) : null;
}

function collectSubtree(map, id, found = new Set()) {
  const queue = [id];
  while (queue.length) {
    const next = queue.pop();
    const node = map.get(next);
    if (!node || found.has(next)) continue;
    found.add(next);
    queue.push(...(node.children || []));
  }
  return found;
}

function detach(map, ops, node) {
  if (!node.parent) return;
  const parent = map.get(node.parent);
  if (parent && Array.isArray(parent.children)) {
    parent.children = parent.children.filter((childId) => childId !== node.id);
    parent.updatedAt = Date.now();
    ops.put(parent);
  }
}

function deleteInsideMutation(map, ops, id) {
  const node = map.get(id);
  if (!node) return false;
  if (LOCKED_IDS.has(node.id)) throw new Error('This folder belongs to AizanoiOS and cannot be deleted.');
  detach(map, ops, node);
  for (const deleteId of collectSubtree(map, id)) ops.delete(deleteId);
  return true;
}

/** Move an item to another folder in one step. A folder never goes into itself; a name already taken there gets a number. */
export async function moveNode(id, folderId) {
  return mutateNodes((map, ops) => {
    const node = map.get(id);
    if (!node || isTrashed(map, node)) throw workspaceError('missing', 'Item not found');
    if (LOCKED_IDS.has(node.id)) throw new Error('This folder belongs to AizanoiOS and cannot be moved.');
    const parentNode = targetFolder(map, folderId);
    if (parentNode.id === node.parent) return node;
    if (parentNode.id === node.id || ancestors(map, parentNode).some((folder) => folder.id === node.id)) throw new Error('A folder cannot be moved into itself.');
    const name = availableName(map, parentNode, node.name, { folder:node.kind === 'folder' });
    detach(map, ops, node);
    Object.assign(node, { name, parent:parentNode.id, updatedAt:Date.now() });
    return attach(map, ops, parentNode, node);
  });
}

/** Move a node into the Recycle Bin. Already there (a stale second window): nothing happens, it is never deleted. */
export async function trashNode(id) {
  return mutateNodes((map, ops) => {
    const node = map.get(id);
    if (!node) return false;
    if (LOCKED_IDS.has(node.id)) throw new Error('This folder belongs to AizanoiOS and cannot be deleted.');
    if (node.parent === RECYCLE_ID) return true;
    const bin = map.get(RECYCLE_ID);
    if (!bin) throw new Error('The Recycle Bin could not be opened.');
    node.previousParent = node.parent;
    detach(map, ops, node);
    node.parent = RECYCLE_ID;
    node.updatedAt = Date.now();
    bin.children = [...new Set([...(bin.children || []), node.id])];
    bin.updatedAt = Date.now();
    ops.put(node);
    ops.put(bin);
    return true;
  });
}

export async function deleteNode(id) {
  return mutateNodes((map, ops) => deleteInsideMutation(map, ops, id));
}

function usableRestoreParent(map, id) {
  const node = id ? map.get(id) : null;
  return node?.kind === 'folder' && !isTrashed(map, node) ? node : null;
}

/** Restore a recycled item to its original parent when possible, else Documents. */
export async function restoreNode(id) {
  return mutateNodes((map, ops) => {
    const node = map.get(id);
    if (!node || node.parent !== RECYCLE_ID) return false;
    const bin = map.get(RECYCLE_ID);
    const parentNode = usableRestoreParent(map, node.previousParent) || map.get(DOCUMENTS_ID);
    if (!bin || !parentNode) throw new Error('The Workspace folders could not be opened.');
    bin.children = (bin.children || []).filter((childId) => childId !== node.id);
    bin.updatedAt = Date.now();
    node.name = availableName(map, parentNode, node.name, { folder:node.kind === 'folder' });
    node.parent = parentNode.id;
    delete node.previousParent;
    node.updatedAt = Date.now();
    parentNode.children = [...new Set([...(parentNode.children || []), node.id])];
    parentNode.updatedAt = Date.now();
    ops.put(bin);
    ops.put(parentNode);
    ops.put(node);
    return true;
  });
}

export async function emptyRecycleBin() {
  return mutateNodes((map, ops) => {
    const bin = map.get(RECYCLE_ID);
    if (!bin) return true;
    const ids = new Set();
    for (const childId of bin.children || []) collectSubtree(map, childId, ids);
    for (const id of ids) ops.delete(id);
    bin.children = [];
    bin.updatedAt = Date.now();
    ops.put(bin);
    return true;
  });
}

export function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(1)} GB`;
}
