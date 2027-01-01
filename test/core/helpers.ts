import { DatabaseSync } from 'node:sqlite';
import { openDb, type Connection } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import type { Taxon } from '../../src/core/types';

export * from './fixtures';

export const connection = (sqlite = new DatabaseSync(':memory:')): Connection => ({
  all: async (sql, params) => sqlite.prepare(sql).all(...params),
  exec: async (sql) => sqlite.exec(sql),
});

export const memoryStore = async () => {
  let clock = 1_000;
  return createStore(await openDb(connection()), () => clock++);
};

export const pack = {
  id: 'q', label: 'Wasps', blind: false,
  filter: { group: null, taxon: null, place: null, order: 'newest' as const },
};

export const identify = (t: Taxon, disagreement: boolean | null = null) =>
  ({ kind: 'identify', taxon: t, disagreement, body: null }) as const;
