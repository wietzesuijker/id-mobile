import { openDatabaseAsync } from 'expo-sqlite';
import { openDb } from './db';

/** `onMoved` is for browsers, where another tab can take over. */
export async function openAppDb(_onMoved: () => void) {
  const sqlite = await openDatabaseAsync('namely-wild.db');
  await sqlite.execAsync('PRAGMA journal_mode = WAL');
  return openDb({
    all: (sql, params) => sqlite.getAllAsync(sql, params),
    exec: (sql) => sqlite.execAsync(sql),
  });
}
