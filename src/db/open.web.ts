import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { openDb } from './db';

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('The browser did not save'));
  });

const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

/** Long enough for a reloading page to let go of the lock. */
const TAB_WAIT_MS = 2_000;

// expo-sqlite needs cross-origin isolation headers that static hosts such as GitHub Pages cannot send.
// shortcut: the whole file is rewritten after each write, fine for a few MB, and only one tab may have it open.
// Move to OPFS if the web app becomes more than a way to try it.
export async function openAppDb() {
  if (!navigator.locks || !('timeout' in AbortSignal))
    throw new Error('ID Mobile needs a newer browser to keep your names safe.');
  await new Promise<void>((resolve, reject) => {
    navigator.locks.request('id-mobile', { signal: AbortSignal.timeout(TAB_WAIT_MS) }, () => {
      resolve();
      return new Promise(() => {}); // held until the tab closes
    }).catch((e: unknown) => reject(
      e instanceof DOMException && ['TimeoutError', 'AbortError'].includes(e.name)
        ? new Error('ID Mobile is open in another tab. Close that one, then try again.') : e,
    ));
  });
  const opening = indexedDB.open('id-mobile', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('files');
  const idb = await request(opening);

  const SQL = await initSqlJs();
  let saved = await request<Uint8Array | undefined>(idb.transaction('files').objectStore('files').get('db'));
  let sqlite = new SQL.Database(saved);
  const db = await openDb({
    async all(sql, params) {
      const statement = sqlite.prepare(sql);
      try {
        statement.bind(params);
        const rows: unknown[] = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally {
        statement.free();
      }
    },
    exec: async (sql) => void sqlite.exec(sql),
    async committed() {
      try {
        const bytes = sqlite.export();
        const tx = idb.transaction('files', 'readwrite');
        tx.objectStore('files').put(bytes, 'db');
        await finished(tx);
        saved = bytes;
      } catch (e) {
        // What was not saved must not be sent either, so go back to what is on disk.
        sqlite.close();
        sqlite = new SQL.Database(saved);
        throw e;
      } finally {
        // export() and reopening both turn this off.
        sqlite.exec('PRAGMA foreign_keys = ON');
      }
    },
  });
  // A failed save goes back to these bytes, and they must have the layout this version reads.
  saved = sqlite.export();
  sqlite.exec('PRAGMA foreign_keys = ON');
  return db;
}
