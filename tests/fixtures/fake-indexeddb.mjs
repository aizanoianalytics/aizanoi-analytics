/**
 * Small in-memory IndexedDB for Node tests of the Workspace storage code.
 *
 * It models the parts data safety depends on: structured cloning, asynchronous requests, transactions that
 * become inactive between tasks, serialized read-write transactions, rollback on error/abort, connection close
 * and `versionchange`. It is not a general IndexedDB implementation.
 */
export function createFakeIndexedDB() {
  const databases = new Map();
  const control = { failPut:null, failOpen:null, databases };
  const later = (fn) => setImmediate(fn);

  class Request { constructor() { this.result = undefined; this.error = null; } }

  function startTransaction(db, name, mode) {
    const data = db.data;
    const tx = { mode, error:null, oncomplete:null, onabort:null, onerror:null };
    let active = true, finished = false, started = false, pending = 0, working = null;
    const queue = [];
    const release = () => { data.locks.shift(); data.locks[0]?.(); };
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      if (commit) { if (mode === 'readwrite') data.stores.set(name, working); later(() => { release(); tx.oncomplete?.({}); }); }
      else later(() => { if (started) release(); else data.locks.splice(data.locks.indexOf(start), 1); tx.onabort?.({}); });
    };
    const pump = () => {
      if (finished) return;
      const job = queue.shift();
      if (!job) { if (!pending) finish(true); return; }
      later(() => {
        if (finished) return;
        pending -= 1;
        try { job.request.result = job.run(); } catch (error) { job.request.error = error; }
        active = true;
        const event = { target:job.request };
        if (job.request.error) { job.request.onerror?.(event); tx.error = job.request.error; active = false; finish(false); return; }
        try { job.request.onsuccess?.(event); } catch (error) { tx.error = error; finish(false); throw error; }
        queueMicrotask(() => { active = false; pump(); });
      });
    };
    const start = () => { started = true; working = mode === 'readwrite' ? new Map(data.stores.get(name)) : data.stores.get(name); pump(); };
    const ask = (run) => {
      if (!active || finished) throw new DOMException('The transaction is not active.', 'TransactionInactiveError');
      const request = new Request();
      pending += 1;
      queue.push({ request, run });
      return request;
    };
    const write = (run) => {
      if (mode !== 'readwrite') throw new DOMException('read only', 'ReadOnlyError');
      return ask(run);
    };
    tx.abort = () => finish(false);
    tx.objectStore = () => ({
      get:(id) => ask(() => structuredClone(working.get(id))),
      getAll:() => ask(() => [...working.keys()].sort().map((key) => structuredClone(working.get(key)))),
      put:(value) => {
        const copy = structuredClone(value);
        return write(() => { const failure = control.failPut?.(copy); if (failure) throw failure; working.set(copy.id, copy); return copy.id; });
      },
      delete:(id) => write(() => { working.delete(id); }),
      clear:() => write(() => { working.clear(); }),
    });
    data.locks.push(start);
    later(() => { active = false; if (data.locks[0] === start && !started) start(); });
    return tx;
  }

  function open(name, version) {
    const request = new Request();
    later(() => {
      if (control.failOpen) { request.error = control.failOpen; request.onerror?.({ target:request }); return; }
      let data = databases.get(name);
      if (!data) { data = { version:0, stores:new Map(), locks:[], connections:new Set() }; databases.set(name, data); }
      const db = {
        data, closed:false, onversionchange:null, onclose:null,
        objectStoreNames:{ contains:(store) => data.stores.has(store) },
        createObjectStore:(store) => { data.stores.set(store, new Map()); },
        transaction(store, mode) {
          if (db.closed) throw new DOMException('The database connection is closing.', 'InvalidStateError');
          return startTransaction(db, store, mode);
        },
        close() { db.closed = true; data.connections.delete(db); },
      };
      data.connections.add(db);
      request.result = db;
      if (data.version < version) { data.version = version; request.onupgradeneeded?.({ target:request }); }
      request.onsuccess?.({ target:request });
    });
    return request;
  }

  return {
    control,
    indexedDB:{
      open,
      deleteDatabase(name) { for (const db of [...(databases.get(name)?.connections || [])]) db.onversionchange?.({}); databases.delete(name); return new Request(); },
    },
    /** Raw stored records, for seeding and inspection. */
    raw(name = 'aizanoi-workspace', store = 'files') { return databases.get(name)?.stores.get(store); },
    seed(nodes, name = 'aizanoi-workspace', store = 'files') {
      databases.set(name, { version:2, stores:new Map([[store, new Map(nodes.map((node) => [node.id, structuredClone(node)]))]]), locks:[], connections:new Set() });
    },
  };
}

let instance = 0;
/** A fresh copy of the Workspace core, as another tab or a reloaded page would have. */
export async function loadWorkspaceTab(fake) {
  globalThis.indexedDB = fake.indexedDB;
  instance += 1;
  return import(`../../frontend/js/v3/workspace/fs.js?tab=${instance}`);
}
