const DB_NAME = 'foto-sortierer';
const DB_VERSION = 1;

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('photos')) {
        const s = db.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('sourceId', 'sourceId', { unique: false });
        s.createIndex('addedAt', 'addedAt', { unique: false });
        s.createIndex('albumId', 'albumId', { unique: false });
        s.createIndex('decidedAt', 'decidedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('albums')) db.createObjectStore('albums', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('sources')) db.createObjectStore('sources', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    fn(t.objectStore(store));
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function get(store, key) {
  const db = await openDb();
  const s = db.transaction(store, 'readonly').objectStore(store);
  return reqToPromise(s.get(key));
}

export async function getAll(store) {
  const db = await openDb();
  const s = db.transaction(store, 'readonly').objectStore(store);
  return reqToPromise(s.getAll());
}

export async function getAllByIndex(store, index, key) {
  const db = await openDb();
  const s = db.transaction(store, 'readonly').objectStore(store).index(index);
  return reqToPromise(s.getAll(key));
}

export async function put(store, value) {
  const db = await openDb();
  return tx(db, store, 'readwrite', (s) => s.put(value));
}

export async function del(store, key) {
  const db = await openDb();
  return tx(db, store, 'readwrite', (s) => s.delete(key));
}

export async function clearStore(store) {
  const db = await openDb();
  return tx(db, store, 'readwrite', (s) => s.clear());
}

export async function countStore(store) {
  const db = await openDb();
  const s = db.transaction(store, 'readonly').objectStore(store);
  return reqToPromise(s.count());
}

export async function updateRecord(store, key, mutator) {
  const cur = await get(store, key);
  if (!cur) return null;
  const next = mutator(cur) || cur;
  await put(store, next);
  return next;
}
