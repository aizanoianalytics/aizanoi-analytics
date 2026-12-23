/** Aizanoi Workspace backup, restore and browser-storage durability helpers. */
import {
  allNodes,
  repairTree,
  replaceAllNodes,
  newId,
  cleanName,
  formatSize,
  ROOT_ID,
  DOCUMENTS_ID,
  PICTURES_ID,
  MUSIC_ID,
  RECYCLE_ID,
} from './fs.js';

const BACKUP_SCHEMA = 'aizanoi-workspace-backup';
const BACKUP_VERSION = 1;
/* A backup is restored through one JSON string, and browsers cap strings (about 536 million characters in
 * Chromium). A larger export would look fine and could never be restored, so it is refused up front. */
const MAX_BACKUP_BYTES = 480 * 1024 * 1024;
const READ_CHUNK_BYTES = 3 * 256 * 1024; // a multiple of 3, so base64 chunks join without padding
const REQUIRED_IDS = Object.freeze([ROOT_ID, DOCUMENTS_ID, PICTURES_ID, MUSIC_ID, RECYCLE_ID]);

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunks = [];
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
  }
  return btoa(chunks.join(''));
}

function base64ToBytes(value) {
  const binary = atob(String(value || ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function describeNode(node) {
  const record = {
    id:String(node.id),
    kind:node.kind === 'folder' ? 'folder' : 'file',
    name:String(node.name || ''),
    parent:node.parent == null ? null : String(node.parent),
    children:Array.isArray(node.children) ? node.children.map(String) : [],
    createdAt:Number(node.createdAt) || 0,
    updatedAt:Number(node.updatedAt) || 0,
  };
  if (node.previousParent != null) record.previousParent = String(node.previousParent);
  if (record.kind === 'file') {
    record.mime = String(node.mime || node.blob?.type || 'application/octet-stream');
    record.size = Number(node.size) || node.blob?.size || 0;
  }
  return record;
}

/** Text parts of one node; content is read in chunks so a large file never needs one giant string. */
async function serializeNode(node, unreadable) {
  const record = describeNode(node);
  if (record.kind === 'folder') return [JSON.stringify(record)];
  if (node.blob instanceof Blob) {
    try {
      const parts = [JSON.stringify({ ...record, blob:{ type:node.blob.type || record.mime, base64:'' } }).slice(0, -3)];
      for (let offset = 0; offset < node.blob.size; offset += READ_CHUNK_BYTES) {
        parts.push(bytesToBase64(await node.blob.slice(offset, offset + READ_CHUNK_BYTES).arrayBuffer()));
      }
      parts.push('"}}');
      return parts;
    } catch (_) { /* the browser lost this file's data: keep the rest of the backup */ }
  }
  if (record.size) unreadable.push(record.name);
  return [JSON.stringify({ ...record, blob:null })];
}

function validateArchive(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('This is not an Aizanoi Workspace backup.');
  if (value.schema !== BACKUP_SCHEMA || value.version !== BACKUP_VERSION) throw new Error('This backup was made by a different version of AizanoiOS and cannot be read here.');
  if (!Array.isArray(value.nodes) || !value.nodes.length) throw new Error('This Workspace backup is empty: it holds no files or folders.');

  const ids = new Set();
  const rawById = new Map();
  for (const raw of value.nodes) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('This Workspace backup is damaged: one of its records cannot be read.');
    const id = String(raw.id || '');
    if (!id || ids.has(id)) throw new Error('This Workspace backup is damaged: some files are listed twice or not labelled.');
    if (!['folder', 'file'].includes(raw.kind)) throw new Error(`This Workspace backup is damaged: item ${id} is neither a file nor a folder.`);
    ids.add(id);
    rawById.set(id, raw);
  }
  for (const id of REQUIRED_IDS) if (!ids.has(id)) throw new Error('This Workspace backup is incomplete: the main folders are missing.');

  const decoded = [];
  for (const [id, raw] of rawById) {
    const parent = raw.parent == null ? null : String(raw.parent);
    const children = Array.isArray(raw.children) ? raw.children.map(String) : [];
    // Links to missing items (written by older exports) are repaired on restore; contradictory ones mean a damaged file.
    for (const childId of children) {
      if (!ids.has(childId)) continue;
      if (String(rawById.get(childId)?.parent ?? '') !== id) throw new Error(`This Workspace backup is damaged: it does not say clearly which folder ${childId} is in.`);
    }
    const node = {
      id,
      kind:raw.kind,
      name:cleanName(raw.name),
      parent,
      children,
      createdAt:Number(raw.createdAt) || 0,
      updatedAt:Number(raw.updatedAt) || 0,
    };
    if (raw.previousParent != null) node.previousParent = String(raw.previousParent);
    if (raw.kind === 'file') {
      const blobRecord = raw.blob;
      const mime = String(raw.mime || blobRecord?.type || 'application/octet-stream');
      let blob = null;
      if (blobRecord != null) {
        if (!blobRecord || typeof blobRecord !== 'object' || typeof blobRecord.base64 !== 'string') throw new Error(`This Workspace backup is damaged: the contents of file ${id} are missing.`);
        try { blob = new Blob([base64ToBytes(blobRecord.base64)], { type:String(blobRecord.type || mime) }); }
        catch { throw new Error(`This Workspace backup is damaged: the contents of file ${id} cannot be read.`); }
      }
      node.mime = mime;
      node.size = blob?.size || 0;
      node.blob = blob;
      // A fresh version makes an editor that still shows the pre-restore text ask before overwriting.
      node.contentVersion = newId('v');
    }
    decoded.push(node);
  }

  const root = rawById.get(ROOT_ID);
  const recycle = rawById.get(RECYCLE_ID);
  if (root?.parent != null || recycle?.parent != null) throw new Error('This Workspace backup is damaged: its main folders are in the wrong place.');
  return decoded;
}

/**
 * Build the backup file. Files whose data the browser can no longer read are listed through `onUnreadable`
 * and kept as empty entries, so one damaged file cannot block the backup of everything else.
 */
export async function exportWorkspaceBackup({ onUnreadable } = {}) {
  const map = await allNodes();
  repairTree(map);
  const contentBytes = [...map.values()].reduce((sum, node) => sum + (node.blob?.size || 0), 0);
  if (contentBytes * 4 / 3 > MAX_BACKUP_BYTES) {
    throw new Error(`These files hold ${formatSize(contentBytes)}, too much for one backup file (about ${formatSize(MAX_BACKUP_BYTES * 3 / 4)} at most). Download and remove the largest files first, for example music or video, then export again.`);
  }
  const unreadable = [];
  const header = { schema:BACKUP_SCHEMA, version:BACKUP_VERSION, exportedAt:new Date().toISOString() };
  const parts = [`${JSON.stringify(header).slice(0, -1)},"nodes":[\n`];
  let separator = '';
  for (const node of [...map.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    parts.push(new Blob([separator, ...await serializeNode(node, unreadable)]));
    separator = ',\n';
  }
  parts.push('\n]}\n');
  if (unreadable.length) onUnreadable?.(unreadable);
  return new Blob(parts, { type:'application/json' });
}

export async function importWorkspaceBackup(source) {
  if (!(source instanceof Blob)) throw new Error('Choose an Aizanoi Workspace backup file.');
  if (source.size > MAX_BACKUP_BYTES + 16 * 1024 * 1024) throw new Error(`This file is ${formatSize(source.size)}, larger than any Workspace backup. Nothing was changed.`);
  let parsed;
  try { parsed = JSON.parse(await source.text()); }
  catch { throw new Error('This file is not a readable Workspace backup. It may be damaged or cut short.'); }
  const nodes = validateArchive(parsed);
  await replaceAllNodes(nodes);
  return { nodeCount:nodes.length, exportedAt:parsed.exportedAt || null };
}

export async function workspaceStorageStatus() {
  const storage = globalThis.navigator?.storage;
  if (!storage) return { supported:false, persisted:null, usage:null, quota:null };
  let persisted = null;
  let usage = null;
  let quota = null;
  try { if (typeof storage.persisted === 'function') persisted = await storage.persisted(); } catch (_) {}
  try {
    if (typeof storage.estimate === 'function') {
      const estimate = await storage.estimate();
      usage = Number.isFinite(estimate?.usage) ? estimate.usage : null;
      quota = Number.isFinite(estimate?.quota) ? estimate.quota : null;
    }
  } catch (_) {}
  return { supported:true, persisted, usage, quota };
}

export async function requestWorkspacePersistence() {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.persist !== 'function') return null;
  try { return Boolean(await storage.persist()); }
  catch { return false; }
}
