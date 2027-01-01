import { openDatabaseAsync } from 'expo-sqlite';
import { openDb } from './db';

export async function openAppDb() {
  const sqlite = await openDatabaseAsync('namely-wild.db');
  await sqlite.execAsync('PRAGMA journal_mode = WAL');
  return openDb({
    all: (sql, params) => sqlite.getAllAsync(sql, params),
    exec: (sql) => sqlite.execAsync(sql),
  });
}
