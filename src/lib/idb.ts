import type { TrackerState } from './types';

/**
 * Tiny IndexedDB mirror used as a second line of defence. If localStorage is
 * cleared or corrupted, Ironclad can restore the latest snapshot from here.
 * Every function is fail-safe: errors are swallowed and never break the app.
 */
const DB_NAME = 'ironclad-tracker';
const STORE = 'snapshots';
const KEY = 'state';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    void (async () => {
      const db = await openDb();
      if (!db) return resolve(null);
      try {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => resolve(null);
        tx.oncomplete = () => db.close();
        tx.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    })();
  });
}

export async function idbSave(state: TrackerState): Promise<void> {
  const clone: TrackerState = JSON.parse(JSON.stringify(state));
  await run('readwrite', (store) => store.put(clone, KEY));
}

export async function idbLoad(): Promise<TrackerState | null> {
  const result = await run<TrackerState | undefined>('readonly', (store) => store.get(KEY));
  return result ?? null;
}

export async function idbClear(): Promise<void> {
  await run('readwrite', (store) => store.delete(KEY));
}
