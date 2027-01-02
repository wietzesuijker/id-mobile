export type Value = string | number | null;
export type Statement = [sql: string, params?: Value[]];

/** What a platform has to provide. */
export type Connection = {
  all(sql: string, params: Value[]): Promise<unknown[]>;
  exec(sql: string): Promise<void>;
  /** Runs after each committed write, for platforms that persist by hand. Migrations wait for the next write. */
  committed?(): Promise<void>;
};

export type Db = {
  all<T>(sql: string, params?: Value[]): Promise<T[]>;
  /** Applies every statement or none. Returns how many rows the first one changed. */
  write(...statements: Statement[]): Promise<number>;
};

export const MIGRATIONS = [
  `
  CREATE TABLE pack (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    filter TEXT NOT NULL,
    blind INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    names_ready INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE observation (
    uuid TEXT PRIMARY KEY,
    id INTEGER NOT NULL UNIQUE,
    json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );
  CREATE TABLE pack_item (
    pack_id TEXT NOT NULL REFERENCES pack(id) ON DELETE CASCADE,
    observation_uuid TEXT NOT NULL REFERENCES observation(uuid),
    position INTEGER NOT NULL,
    PRIMARY KEY (pack_id, observation_uuid)
  ) WITHOUT ROWID;
  CREATE INDEX pack_item_observation ON pack_item(observation_uuid);
  CREATE TABLE photo (
    id INTEGER PRIMARY KEY,
    uri TEXT NOT NULL,
    bytes INTEGER NOT NULL
  );
  CREATE TABLE taxon (
    id INTEGER PRIMARY KEY,
    json TEXT NOT NULL,
    rank_level INTEGER NOT NULL,
    search TEXT NOT NULL
  );
  CREATE TABLE checklist (
    pack_id TEXT NOT NULL REFERENCES pack(id) ON DELETE CASCADE,
    taxon_id INTEGER NOT NULL REFERENCES taxon(id),
    count INTEGER NOT NULL,
    PRIMARY KEY (pack_id, taxon_id)
  ) WITHOUT ROWID;
  CREATE TABLE decision (
    observation_uuid TEXT PRIMARY KEY REFERENCES observation(uuid),
    json TEXT NOT NULL,
    seen TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending', 'sending', 'sent', 'held')),
    reason TEXT,
    detail TEXT,
    decided_at INTEGER NOT NULL,
    sent_at INTEGER,
    CHECK ((state = 'held') = (reason IS NOT NULL))
  );
  CREATE INDEX decision_state ON decision(state, decided_at);
  CREATE TABLE blind_pick (
    observation_uuid TEXT PRIMARY KEY,
    pick TEXT NOT NULL,
    existing TEXT,
    agreement TEXT,
    picked_at INTEGER NOT NULL
  );
  CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  'ALTER TABLE decision ADD COLUMN cut_off_at INTEGER',
  // The same photo can be kept large, to be named, and medium, to compare with.
  `
  CREATE TABLE sized_photo (
    id INTEGER NOT NULL,
    size TEXT NOT NULL,
    uri TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    PRIMARY KEY (id, size)
  ) WITHOUT ROWID;
  INSERT INTO sized_photo SELECT id, 'large', uri, bytes FROM photo;
  DROP TABLE photo;
  ALTER TABLE sized_photo RENAME TO photo;
  ALTER TABLE checklist ADD COLUMN photo TEXT;
  `,
  // On its own, because a name that may still arrive outlives the decision it came from.
  `
  CREATE TABLE cut_off (
    observation_uuid TEXT PRIMARY KEY,
    login TEXT NOT NULL,
    at INTEGER NOT NULL
  ) WITHOUT ROWID;
  INSERT INTO cut_off SELECT observation_uuid, '', cut_off_at FROM decision WHERE cut_off_at IS NOT NULL;
  ALTER TABLE decision DROP COLUMN cut_off_at;
  ALTER TABLE decision ADD COLUMN sender TEXT;
  UPDATE decision SET sender = '' WHERE state = 'sending';
  `,
  // A pack is now a feed that goes on. The ones from before keep the size they were downloaded at.
  // Practice answers have no foreign keys, because they outlive the feed and the record they were given on.
  `
  ALTER TABLE pack ADD COLUMN kind TEXT NOT NULL DEFAULT 'identify';
  ALTER TABLE pack ADD COLUMN exhausted INTEGER NOT NULL DEFAULT 0;
  UPDATE pack SET exhausted = 1;
  CREATE TABLE nearby (
    observation_uuid TEXT PRIMARY KEY,
    json TEXT NOT NULL,
    radius INTEGER NOT NULL,
    fetched_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE practice (
    observation_uuid TEXT PRIMARY KEY,
    pick TEXT,
    matched INTEGER NOT NULL,
    at INTEGER NOT NULL,
    species_id INTEGER NOT NULL,
    species TEXT NOT NULL,
    family_id INTEGER,
    choices INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX practice_family ON practice(family_id);
  `,
  // Records a practice feed turned down, so that it does not draw them again.
  `
  CREATE TABLE rejected (
    pack_id TEXT NOT NULL REFERENCES pack(id) ON DELETE CASCADE,
    observation_uuid TEXT NOT NULL,
    PRIMARY KEY (pack_id, observation_uuid)
  ) WITHOUT ROWID;
  `,
  // What became of the names sent. On its own, because it outlives the feed, and with it the decision and the record.
  `
  CREATE TABLE sent_name (
    observation_uuid TEXT PRIMARY KEY,
    observation_id INTEGER NOT NULL,
    taxon TEXT NOT NULL,
    login TEXT,
    photo TEXT,
    sent_at INTEGER NOT NULL,
    read_at INTEGER,
    result TEXT,
    unseen INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID;
  INSERT INTO sent_name (observation_uuid, observation_id, taxon, login, photo, sent_at)
    SELECT o.uuid, o.id, d.json -> '$.taxon', nullif(d.sender, ''), o.json -> '$.photos[0]', coalesce(d.sent_at, d.decided_at)
    FROM decision d JOIN observation o ON o.uuid = d.observation_uuid
    WHERE d.state = 'sent' AND d.json ->> 'kind' = 'identify' ORDER BY d.sent_at DESC LIMIT 100;
  `,
  // Whether a name finished its record. Names sent before this leave the grade unknown, and then nothing is claimed for them.
  `
  ALTER TABLE sent_name ADD COLUMN grade_before TEXT;
  ALTER TABLE sent_name ADD COLUMN research INTEGER;
  `,
  // The login a name may go out under without a press of Send. Names given before this wait for the press.
  'ALTER TABLE decision ADD COLUMN release_to TEXT',
  // When the records that wait for an answer were last read again. Null until then.
  'ALTER TABLE pack ADD COLUMN read_at INTEGER',
  // Species names in another language are looked for after every change.
  "CREATE INDEX taxon_language ON taxon (coalesce(json ->> '$.language', 'en'))",
  // Every reading of a feed leaves out the records of people hidden here.
  "CREATE INDEX observation_observer ON observation (json ->> '$.observer')",
];

/** Its own class, so that the app can say this in the reader's language. */
export class NewerData extends Error {
  override message = 'This data was written by a newer version of the app. Update the app to open it.';
}

/** Only one browser tab can have the data open. */
export class OtherTab extends Error {
  override message = 'Namely Wild is open in another tab.';
}

/** One connection, one operation at a time, so no read ever lands inside another caller's transaction. */
export async function openDb(connection: Connection): Promise<Db> {
  let tail: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = tail.then(job, job);
    tail = mine;
    return mine;
  };

  const transact = async <T>(body: () => Promise<T>): Promise<T> => {
    await connection.exec('BEGIN IMMEDIATE');
    try {
      const result = await body();
      await connection.exec('COMMIT');
      return result;
    } catch (e) {
      await connection.exec('ROLLBACK');
      throw e;
    }
  };

  await connection.exec('PRAGMA foreign_keys = ON');
  const [row] = (await connection.all('PRAGMA user_version', [])) as { user_version: number }[];
  const version = row?.user_version ?? 0;
  if (version > MIGRATIONS.length) throw new NewerData();
  for (let v = version; v < MIGRATIONS.length; v++) {
    await transact(async () => {
      await connection.exec(MIGRATIONS[v]!);
      await connection.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }

  return {
    all: <T>(sql: string, params: Value[] = []) =>
      inTurn(() => connection.all(sql, params) as Promise<T[]>),
    write: (...statements) =>
      inTurn(async () => {
        const changed = await transact(async () => {
          const run = ([sql, params = []]: Statement) => connection.all(sql, params);
          const [first, ...rest] = statements;
          if (!first) return 0;
          await run(first);
          const [row] = (await connection.all('SELECT changes() AS changed', [])) as { changed: number }[];
          for (const statement of rest) await run(statement);
          return row?.changed ?? 0;
        });
        await connection.committed?.();
        return changed;
      }),
  };
}
