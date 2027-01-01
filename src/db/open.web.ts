import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { openDb } from './db';

const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

// expo-sqlite needs cross-origin isolation headers that static hosts such as GitHub Pages cannot send.
// shortcut: the whole file is rewritten after each write and two tabs overwrite each other, fine for a few
// MB in one tab. Move to OPFS if the web app becomes more than a way to try it.
export async function openAppDb() {
  const opening = indexedDB.open('id-mobile', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('files');
  const idb = await request(opening);
  const files = (mode: IDBTransactionMode) => idb.transaction('files', mode).objectStore('files');

  const SQL = await initSqlJs();
  const saved = await request<Uint8Array | undefined>(files('readonly').get('db'));
  const sqlite = new SQL.Database(saved);
  return openDb({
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
      const bytes = sqlite.export();
      // export() reopens the database, which turns this off.
      sqlite.exec('PRAGMA foreign_keys = ON');
      await request(files('readwrite').put(bytes, 'db'));
    },
  });
}
