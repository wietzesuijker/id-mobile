import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { text } from '../text';
import { openDb, OtherTab } from './db';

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

/** Long enough for a reloading page, or for another tab that finishes a save, to let go of the lock. */
const TAB_WAIT_MS = 2_000;

/** A tab that is still opening does not hear the first request. */
const ASK_AGAIN_MS = 200;

/** Sign-in comes back to a small window of this app, and the tab that asked for it must stay open. */
const askedToOpen = () => !location.pathname.endsWith('/oauth');

// expo-sqlite needs cross-origin isolation headers that static hosts such as GitHub Pages cannot send.
// shortcut: the whole file is rewritten after each write, fine for a few MB, and only one tab may have it open,
// so the newest tab gets it and the one before stops reading and saving first.
// Move to OPFS if the web app becomes more than a way to try it.
export async function openAppDb(onMoved: () => void) {
  if (!navigator.locks || !('timeout' in AbortSignal))
    throw new Error(text.start.oldBrowser);
  const tabs = new BroadcastChannel('namely-wild');
  const ask = () => { if (askedToOpen()) tabs.postMessage('open'); };
  ask();
  const asking = setInterval(ask, ASK_AGAIN_MS);
  let letGo = () => {};
  await new Promise<void>((resolve, reject) => {
    navigator.locks.request('namely-wild', { signal: AbortSignal.timeout(TAB_WAIT_MS) }, () => {
      resolve();
      return new Promise<void>((done) => { letGo = done; }); // held until the tab closes or another one opens
    }).catch((e: unknown) => reject(
      e instanceof DOMException && ['TimeoutError', 'AbortError'].includes(e.name)
        ? new OtherTab() : e,
    ));
  }).finally(() => clearInterval(asking));
  let moved = false;
  let saving: Promise<unknown> = Promise.resolve();
  const stillHere = () => {
    if (moved) throw new OtherTab();
  };
  tabs.onmessage = async () => {
    // A tab that the browser had paused hears this late, when the other one gave up.
    const { pending } = await navigator.locks.query();
    if (moved || !pending?.some((lock) => lock.name === 'namely-wild')) return;
    moved = true;
    onMoved();
    void saving.catch(() => {}).then(letGo);
  };
  const opening = indexedDB.open('namely-wild', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('files');
  const idb = await request(opening);

  const SQL = await initSqlJs();
  let saved = await request<Uint8Array | undefined>(idb.transaction('files').objectStore('files').get('db'));
  let sqlite = new SQL.Database(saved);
  const db = await openDb({
    async all(sql, params) {
      stillHere();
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
        stillHere();
        const bytes = sqlite.export();
        const tx = idb.transaction('files', 'readwrite');
        tx.objectStore('files').put(bytes, 'db');
        await (saving = finished(tx));
        saved = bytes;
      } catch (e) {
        // What was not saved must not be sent either, so go back to what is on disk.
        sqlite.close();
        sqlite = new SQL.Database(saved);
        sqlite.exec('PRAGMA foreign_keys = ON');
        throw e;
      }
    },
  });
  // A failed save goes back to these bytes, and they must have the layout this version reads.
  saved = sqlite.export();
  return db;
}
