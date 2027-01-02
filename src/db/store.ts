import type { Db, Statement } from './db';
import { HIDDEN, namesOn, packQueries, saveObservation, type KeptSize } from './packs';
import { compare, type Agreement } from '../core/compare';
import type { Language } from '../core/language';
import { snapshot, withName } from '../core/reconcile';
import { searchable, searchPattern, searchWords } from '../core/search';
import type { Since } from '../core/since';
import type {
  ChecklistEntry, Decision, DecisionState, HoldReason, Identification, Observation, Photo, Seen, Taxon,
} from '../core/types';

export type { KeptSize, Nearby, Pack, PracticeAnswer, WantedPhoto } from './packs';

export type DecisionRecord = {
  observation: Observation;
  decision: Decision;
  seen: Seen;
  state: DecisionState;
  reason: HoldReason | null;
  detail: string | null;
  decidedAt: number;
  sentAt: number | null;
  /** The last name posted for this record without an answer, as whom and when. Null once the record has shown what happened. */
  cutOff: { by: string; at: number } | null;
  /** The login it may go out under without a press of Send. Null when it waits for the press. */
  releaseTo: string | null;
};

/** A name on iNaturalist, which outlives its feed. */
export type SentName = {
  uuid: string;
  id: number;
  /** The name that was sent. */
  taxon: Taxon;
  /** Who sent it. Null for some from before this was kept. */
  login: string | null;
  /** The first photo of the record, with its credit. */
  photo: Photo | null;
  sentAt: number;
  /** When the record was last read, or the name sent. */
  readAt: number | null;
  /** Null once the record is no longer stored. */
  record: Observation | null;
  /** What became of it when the record was last read. Null until then. */
  result: Since | null;
  /** The record was not research grade before this name, and now it is, as this name or a finer one. */
  finished: boolean;
  /** The result changed, or the record was finished, since the person last looked. */
  unseen: boolean;
};

export type SoFar = { sent: number; research: number; held: number };

export type Reference = { taxon: Taxon; photo: Photo; uri: string };

export type BlindPick = { pick: Taxon; existing: Taxon | null; agreement: Agreement | null };

type DecisionRow = {
  observation: string; json: string; seen: string; state: DecisionState;
  reason: HoldReason | null; detail: string | null; decided_at: number; sent_at: number | null;
  cut_off_by: string | null; cut_off_at: number | null; release_to: string | null;
};

/** How many sent names `decisions` goes back, and how many are kept with what became of them. */
export const SENT_SHOWN = 100;
/** What needs a look comes first. */
const ORDER: Since['kind'][] = ['disagreed', 'finer', 'agreed', 'waiting', 'withdrawn'];
const rank = (n: SentName) => ORDER.indexOf(n.result?.kind ?? 'waiting');

const toRecord = (r: DecisionRow): DecisionRecord => ({
  observation: JSON.parse(r.observation),
  decision: JSON.parse(r.json),
  seen: JSON.parse(r.seen),
  state: r.state,
  reason: r.reason,
  detail: r.detail,
  decidedAt: r.decided_at,
  sentAt: r.sent_at,
  cutOff: r.cut_off_by === null || r.cut_off_at === null ? null : { by: r.cut_off_by, at: r.cut_off_at },
  releaseTo: r.release_to,
});

/** A record left without photos leaves its packs, unless it has been decided on. */
const DROP_BARE = `DELETE FROM pack_item WHERE observation_uuid NOT IN (SELECT observation_uuid FROM decision)
  AND observation_uuid IN (SELECT uuid FROM observation WHERE json_array_length(json, '$.photos') = 0)`;

/** Whether every feed a record is in is for practice. One that is in no feed any more is not. */
const ONLY_PRACTICE = `coalesce((SELECT min(q.kind = 'practice') FROM pack_item i JOIN pack q ON q.id = i.pack_id
  WHERE i.observation_uuid = ?), 0)`;

/** Notes the names being posted as cut off. Runs before they leave the state `sending`. */
const CUT_OFF = `
  INSERT INTO cut_off SELECT observation_uuid, sender, ? FROM decision
  WHERE state = 'sending' AND sender IS NOT NULL AND json ->> 'kind' = 'identify' AND observation_uuid = coalesce(?, observation_uuid)
  ON CONFLICT (observation_uuid) DO UPDATE SET login = excluded.login, at = excluded.at`;

export type Store = ReturnType<typeof createStore>;

/** The same name again, after the app said that it is far from every confirmed record, is the answer to that. */
const KEPT_THOUGH_FAR = `CASE WHEN (reason = 'far' OR json ->> '$.farIsRight') AND json ->> '$.taxon.id' = excluded.json ->> '$.taxon.id'
  THEN json_set(excluded.json, '$.farIsRight', json('true')) ELSE excluded.json END`;

/** In one statement, so that two taps in a row both count. */
const hiddenChange = (how: 'UNION' | 'EXCEPT', login: string): Statement => [
  `INSERT OR REPLACE INTO setting SELECT 'hidden-people', json_group_array(value)
   FROM (SELECT value FROM json_each(${HIDDEN}) ${how} SELECT ?)`, [login]];

const languageOf = (taxon: string) => `coalesce(${taxon} ->> '$.language', 'en')`;
/** A taxon in saved JSON with the common name that the taxon table has for it. */
const renamed = (taxon: string) =>
  `coalesce((SELECT json_set(${taxon}, '$.common', t.json ->> '$.common', '$.language', ${languageOf('t.json')}) FROM taxon t WHERE t.id = ${taxon} ->> '$.id'), ${taxon})`;

export function createStore(db: Db, now: () => number = Date.now) {
  const listeners = new Set<() => void>();
  const write = async (...statements: Statement[]) => {
    const changed = await db.write(...statements);
    listeners.forEach((l) => l());
    return changed > 0;
  };
  const saveTaxa = (taxa: Taxon[]): Statement => [
    `INSERT INTO taxon (id, json, rank_level, search)
     SELECT value ->> 'id', value ->> 'json', value ->> 'level', value ->> 'search' FROM json_each(?)
     WHERE true
     ON CONFLICT (id) DO UPDATE SET json = excluded.json, rank_level = excluded.rank_level, search = excluded.search`,
    [JSON.stringify(taxa.map((t) => ({
      id: t.id, json: JSON.stringify(t), level: t.rankLevel, search: searchable(t.common, t.name),
    })))],
  ];
  const settle = (uuid: string): Statement => ['DELETE FROM cut_off WHERE observation_uuid = ?', [uuid]];
  const decisions = async (where: string, params: (string | number)[] = []) =>
    (await db.all<DecisionRow>(
      `SELECT o.json AS observation, d.*, c.login AS cut_off_by, c.at AS cut_off_at FROM decision d
       JOIN observation o ON o.uuid = d.observation_uuid
       LEFT JOIN cut_off c ON c.observation_uuid = d.observation_uuid WHERE ${where}`, params,
    )).map(toRecord);

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    ...packQueries(db, { write, saveTaxa, now }),
    savePhoto: (id: number, size: KeptSize, uri: string, bytes: number) =>
      write(['INSERT OR REPLACE INTO photo (id, size, uri, bytes) VALUES (?, ?, ?, ?)', [id, size, uri, bytes]]),
    replacePhotos: (records: { uuid: string; photos: Photo[] }[]) =>
      write(
        ...records.map(({ uuid, photos }): Statement =>
          [`UPDATE observation SET json = json_set(json, '$.photos', json(?)) WHERE uuid = ?`, [JSON.stringify(photos), uuid]]),
        [DROP_BARE],
      ),
    forgetPhotos: (uris: string[]) =>
      write(['DELETE FROM photo WHERE uri IN (SELECT value FROM json_each(?))', [JSON.stringify(uris)]]),
    /** Of the photos to name, or with 'medium' of the species to compare them with. */
    async photoUris(size: KeptSize = 'large'): Promise<Map<number, string>> {
      const rows = await db.all<{ id: number; uri: string }>('SELECT id, uri FROM photo WHERE size = ?', [size]);
      return new Map(rows.map((r) => [r.id, r.uri]));
    },
    async photoBytes(): Promise<number> {
      const [row] = await db.all<{ bytes: number }>('SELECT total(bytes) AS bytes FROM photo');
      return row?.bytes ?? 0;
    },

    saveTaxa: (taxa: Taxon[]) => write(saveTaxa(taxa)),
    saveChecklist: (packId: string, entries: ChecklistEntry[]) =>
      write(
        saveTaxa(entries.map((e) => e.taxon)),
        [`INSERT OR REPLACE INTO checklist (pack_id, taxon_id, count)
          SELECT ?, value ->> 'id', value ->> 'count' FROM json_each(?)`,
          [packId, JSON.stringify(entries.map((e) => ({ id: e.taxon.id, count: e.count })))]],
      ),
    /** The taxa whose saved name is in another language. */
    async taxaNotIn(language: Language): Promise<number[]> {
      const saved = languageOf('json');
      // Two comparisons, because an index does not help `<>`.
      const rows = await db.all<{ id: number }>(`SELECT id FROM taxon WHERE ${saved} < ? OR ${saved} > ?`, [language, language]);
      return rows.map((r) => r.id);
    },
    /** Gives the saved records and the species near them the common names that their taxa have now. */
    renameRecords: () => write(
      [`UPDATE observation SET json = json_set(json, '$.taxon', json(${renamed("observation.json -> '$.taxon'")}))
        WHERE json ->> '$.taxon.id' IS NOT NULL`],
      [`UPDATE observation SET json = json_set(json, '$.identifications', json((
          SELECT json_group_array(json_set(i.value, '$.taxon', json(${renamed("i.value -> '$.taxon'")})))
          FROM json_each(observation.json, '$.identifications') i)))`],
      [`UPDATE nearby SET json = (
          SELECT json_group_array(json_set(e.value, '$.taxon', json(${renamed("e.value -> '$.taxon'")}))) FROM json_each(nearby.json) e)`],
    ),
    /** What these taxa look like, as far as a photo of them is on this phone, from any pack. */
    async references(taxonIds: number[]): Promise<Map<number, Reference>> {
      // Packs from before photos came with the nearby species kept them on the checklist.
      const rows = await db.all<{ taxon: string; photo: string; uri: string }>(
        `WITH shown AS (
           SELECT e.value ->> '$.taxon.id' AS taxon_id, e.value -> 'photo' AS photo FROM nearby n, json_each(n.json) e
           UNION ALL SELECT taxon_id, photo FROM checklist WHERE photo IS NOT NULL)
         SELECT t.json AS taxon, s.photo, p.uri FROM shown s
         JOIN taxon t ON t.id = s.taxon_id
         JOIN photo p ON p.id = s.photo ->> 'id' AND p.size = 'medium'
         WHERE s.taxon_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(taxonIds)]);
      return new Map(rows.map((r) => {
        const taxon: Taxon = JSON.parse(r.taxon);
        return [taxon.id, { taxon, photo: JSON.parse(r.photo), uri: r.uri }];
      }));
    },
    namesReady: (packId: string) =>
      write(['UPDATE pack SET names_ready = 1 WHERE id = ?', [packId]]),
    async unknownAncestors(): Promise<number[]> {
      const rows = await db.all<{ id: number }>(
        `SELECT DISTINCT a.value AS id FROM taxon t, json_each(t.json, '$.ancestors') a
         WHERE a.value NOT IN (SELECT id FROM taxon)`);
      return rows.map((r) => r.id);
    },
    async taxa(ids: number[]): Promise<Taxon[]> {
      const rows = await db.all<{ json: string }>(
        `SELECT json FROM taxon WHERE id IN (SELECT value FROM json_each(?))
         ORDER BY rank_level DESC`, [JSON.stringify(ids)]);
      return rows.map((r) => JSON.parse(r.json));
    },
    async searchTaxa(query: string, packId: string | null, limit = 30): Promise<Taxon[]> {
      const words = searchWords(query);
      if (words.length === 0) return [];
      const rows = await db.all<{ json: string }>(
        `SELECT t.json FROM taxon t
         LEFT JOIN checklist c ON c.taxon_id = t.id AND c.pack_id = ?
         WHERE ${words.map(() => 't.search LIKE ?').join(' AND ')}
         ORDER BY ? IN (lower(t.json ->> 'name'), lower(t.json ->> 'common')) DESC,
           t.search LIKE ? DESC, c.count IS NULL AND t.rank_level <= 10, c.count DESC,
           t.rank_level, t.search LIMIT ?`,
        [packId, ...words.map(searchPattern), query.trim().toLowerCase(), ` ${words.join(' ')}%`, limit]);
      return rows.map((r) => JSON.parse(r.json));
    },

    async recentTaxa(limit = 12): Promise<Taxon[]> {
      const rows = await db.all<{ json: string }>(
        `SELECT ${renamed("d.json -> '$.taxon'")} AS json FROM decision d
         WHERE d.json ->> 'kind' = 'identify' GROUP BY d.json ->> '$.taxon.id'
         ORDER BY max(d.decided_at) DESC LIMIT ?`, [limit]);
      return rows.map((r) => JSON.parse(r.json));
    },
    async observation(uuid: string): Promise<Observation | null> {
      const [row] = await db.all<{ json: string }>('SELECT json FROM observation WHERE uuid = ?', [uuid]);
      return row ? JSON.parse(row.json) : null;
    },

    /** Records or replaces a decision. Like `undo` and `restore`, false means it is already on its way. */
    async decide(observation: Observation, decision: Decision, releaseTo: string | null = null) {
      const taken = await write([
        `INSERT INTO decision (observation_uuid, json, seen, state, decided_at, release_to)
         SELECT ?, ?, ?, 'pending', ?, ? WHERE NOT ${ONLY_PRACTICE}
         ON CONFLICT (observation_uuid) DO UPDATE SET json = ${KEPT_THOUGH_FAR},
           seen = json_patch(excluded.seen, json_object('sent', seen -> '$.sent')),
           state = 'pending', reason = NULL, detail = NULL, sent_at = NULL, decided_at = excluded.decided_at,
           release_to = excluded.release_to
         WHERE state != 'sending'`,
        [observation.uuid, JSON.stringify(decision), JSON.stringify(snapshot(observation)), now(), releaseTo, observation.uuid],
      ]);
      if (!taken && (await db.all<{ only: number }>(`SELECT ${ONLY_PRACTICE} AS only`, [observation.uuid]))[0]?.only)
        throw new Error('A record that is only for practice is never named');
      return taken;
    },
    undo: (uuid: string) =>
      write([`DELETE FROM decision WHERE observation_uuid = ? AND state IN ('pending', 'held')`, [uuid]], [DROP_BARE]),
    /** Puts back what a later decision replaced. */
    restore: (r: DecisionRecord) =>
      write([
        `UPDATE decision SET json = ?, seen = ?, state = ?, reason = ?, detail = ?, decided_at = ?, sent_at = ?, release_to = ?
         WHERE observation_uuid = ? AND state IN ('pending', 'held')`,
        [JSON.stringify(r.decision), JSON.stringify(r.seen), r.state === 'sending' ? 'pending' : r.state, r.reason, r.detail, r.decidedAt, r.sentAt, r.releaseTo,
          r.observation.uuid],
      ]),
    pending: () => decisions(`d.state = 'pending' ORDER BY d.decided_at`),
    /** Everything unsent, and the latest of what was sent. */
    decisions: () =>
      decisions(`d.state != 'sent' OR d.observation_uuid IN
        (SELECT observation_uuid FROM decision WHERE state = 'sent' ORDER BY sent_at DESC LIMIT ?)
        ORDER BY d.state = 'held' DESC, d.decided_at DESC`, [SENT_SHOWN]),
    packDecisions: (packId: string) =>
      decisions('d.observation_uuid IN (SELECT observation_uuid FROM pack_item WHERE pack_id = ?)', [packId]),
    async decisionTally(): Promise<Partial<Record<DecisionState, number>>> {
      const rows = await db.all<{ state: DecisionState; n: number }>(
        'SELECT state, count(*) AS n FROM decision GROUP BY state');
      return Object.fromEntries(rows.map((r) => [r.state, r.n]));
    },
    /** What happened to the names given in one feed. */
    async soFar(packId: string): Promise<SoFar> {
      const [row] = await db.all<SoFar>(
        `SELECT total(d.state = 'sent' AND d.json ->> 'kind' = 'identify') AS sent, total(d.state = 'held') AS held,
           total(d.state = 'sent' AND s.research AND s.grade_before <> 'research') AS research
         FROM pack_item i JOIN decision d ON d.observation_uuid = i.observation_uuid
         LEFT JOIN sent_name s ON s.observation_uuid = i.observation_uuid WHERE i.pack_id = ?`, [packId]);
      return { ...row! };
    },
    async decisionFor(uuid: string): Promise<DecisionRecord | null> {
      return (await decisions('d.observation_uuid = ?', [uuid]))[0] ?? null;
    },

    /** A crash can leave decisions mid-send. They go back in line, and reconcile spots any that landed. */
    recover: () => write([CUT_OFF, [now(), null]], [`UPDATE decision SET state = 'pending' WHERE state = 'sending'`]),
    /**
     * Takes a decision out of the identifier's hands. False if they changed or undid it since it was read.
     * `sender` is who it is about to be posted as, or null when nothing will be posted.
     */
    claim: (r: DecisionRecord, sender: string | null) =>
      write([
        `UPDATE decision SET state = 'sending', sender = ? WHERE observation_uuid = ? AND state = 'pending' AND decided_at = ?`,
        [sender, r.observation.uuid, r.decidedAt],
      ]),
    markPending: (uuid: string, cutOff: boolean) =>
      write(
        ...(cutOff ? [[CUT_OFF, [now(), uuid]] satisfies Statement] : []),
        [`UPDATE decision SET state = 'pending' WHERE observation_uuid = ?`, [uuid]],
      ),
    /**
     * `mine` is the name that is now on iNaturalist. It is kept with the record, so that they can change it later.
     * `settled` means that no earlier name of theirs can still arrive unseen.
     * `created` is the identification this send made, which iNaturalist can have saved under another name than `mine`.
     */
    async markSent(uuid: string, mine: Identification | null, settled: boolean, created: string | null = mine?.uuid ?? null) {
      // Read again, because another pack can have brought a newer copy during the send.
      const stored = mine && (await this.observation(uuid));
      const named = mine && stored && withName(stored, mine);
      return write(
        [`UPDATE decision SET state = 'sent', sent_at = ?, seen = json_patch(seen, ?) WHERE observation_uuid = ?`,
          [now(), JSON.stringify({ sent: created ? { uuid: created, at: now() } : undefined }), uuid]],
        ...(named ? [saveTaxa(namesOn(named)), [
          `UPDATE observation SET json = json_set(json, '$.identifications', json(?), '$.taxon', json(?)) WHERE uuid = ?`,
          [JSON.stringify(named.identifications), JSON.stringify(named.taxon), uuid],
        ] satisfies Statement] : []),
        // `cut_off` knows whose name it was when an earlier one turned out to have landed.
        [`INSERT OR REPLACE INTO sent_name (observation_uuid, observation_id, taxon, login, photo, sent_at, read_at, grade_before)
          SELECT o.uuid, o.id, d.json -> '$.taxon', coalesce(?, d.sender, nullif(c.login, '')), o.json -> '$.photos[0]', d.sent_at, d.sent_at, o.json ->> '$.grade'
          FROM decision d JOIN observation o ON o.uuid = d.observation_uuid LEFT JOIN cut_off c ON c.observation_uuid = o.uuid
          WHERE o.uuid = ? AND d.json ->> 'kind' = 'identify'`, [mine?.login ?? null, uuid]],
        [`DELETE FROM sent_name WHERE observation_uuid NOT IN
          (SELECT observation_uuid FROM sent_name ORDER BY sent_at DESC LIMIT ?)`, [SENT_SHOWN]],
        ...(settled ? [settle(uuid)] : []),
      );
    },
    /** The latest sent names, what needs a look first, and the newest first within each. */
    async sentNames(): Promise<SentName[]> {
      const rows = await db.all<{
        observation_uuid: string; observation_id: number; taxon: string; login: string | null; photo: string | null;
        sent_at: number; read_at: number | null; record: string | null; result: string | null; unseen: number;
        grade_before: Observation['grade'] | null; research: number | null;
      }>(`SELECT s.*, o.json AS record FROM sent_name s LEFT JOIN observation o ON o.uuid = s.observation_uuid
          ORDER BY s.sent_at DESC`);
      return rows.map((r): SentName => ({
        uuid: r.observation_uuid, id: r.observation_id, taxon: JSON.parse(r.taxon), login: r.login,
        photo: r.photo && JSON.parse(r.photo), sentAt: r.sent_at, readAt: r.read_at,
        record: r.record && JSON.parse(r.record), result: r.result && JSON.parse(r.result),
        finished: r.research === 1 && r.grade_before !== null && r.grade_before !== 'research', unseen: r.unseen === 1,
      })).sort((a, b) => rank(a) - rank(b));
    },
    /**
     * Notes that these names were read, and whether the record is now research grade as the name or a finer one.
     * Without a `result` the last reading stays. One sent again meanwhile is left alone.
     */
    saveResults: (read: { name: SentName; result: Since | null; research: boolean | null; changed: boolean }[]) =>
      write(...read.map(({ name, result, research, changed }): Statement => [
        `UPDATE sent_name SET read_at = ?, result = coalesce(?, result), research = coalesce(?, research),
           unseen = unseen OR ? OR (? AND NOT coalesce(research, 0) AND grade_before <> 'research')
         WHERE observation_uuid = ? AND sent_at = ?`,
        [now(), result && JSON.stringify(result), research === null ? null : +research, changed ? 1 : 0, +(research ?? false), name.uuid, name.sentAt],
      ])),
    async unseenResults(): Promise<number> {
      const [row] = await db.all<{ n: number }>('SELECT count(*) AS n FROM sent_name WHERE unseen');
      return row?.n ?? 0;
    },
    resultsSeen: () => write(['UPDATE sent_name SET unseen = 0 WHERE unseen']),
    hold: (
      uuid: string, reason: HoldReason, live: Observation | null, settled: boolean, detail: string | null = null,
    ) =>
      write(
        [`UPDATE decision SET state = 'held', reason = ?, detail = ? WHERE observation_uuid = ?`, [reason, detail, uuid]],
        ...(live ? [saveTaxa(namesOn(live)), saveObservation(live, now())] : []),
        ...(settled ? [settle(uuid)] : []),
      ),

    /** The first name given blind stands, whatever is sent afterwards. */
    async pickBlind(observation: Observation, pick: Taxon): Promise<BlindPick> {
      const existing = observation.taxon;
      await write([
        'INSERT OR IGNORE INTO blind_pick VALUES (?, ?, ?, ?, ?)',
        [observation.uuid, JSON.stringify(pick), existing && JSON.stringify(existing),
          existing && compare(pick, existing), now()],
      ]);
      return (await this.blindPick(observation.uuid))!;
    },
    async blindPick(uuid: string): Promise<BlindPick | null> {
      const [r] = await db.all<{ pick: string; existing: string | null; agreement: Agreement | null }>(
        'SELECT pick, existing, agreement FROM blind_pick WHERE observation_uuid = ?', [uuid]);
      return r
        ? { pick: JSON.parse(r.pick), existing: r.existing && JSON.parse(r.existing), agreement: r.agreement }
        : null;
    },

    async blindPicked(): Promise<Set<string>> {
      const rows = await db.all<{ uuid: string }>('SELECT observation_uuid AS uuid FROM blind_pick');
      return new Set(rows.map((r) => r.uuid));
    },

    async setting(key: string): Promise<string | null> {
      const [row] = await db.all<{ value: string }>('SELECT value FROM setting WHERE key = ?', [key]);
      return row?.value ?? null;
    },
    saveSetting: (key: string, value: string) =>
      write(['INSERT OR REPLACE INTO setting VALUES (?, ?)', [key, value]]),

    /** The people whose photos and words are not shown, by login. Known to this phone alone. */
    async hidden(): Promise<string[]> {
      const [row] = await db.all<{ json: string }>(`SELECT ${HIDDEN} AS json`, []);
      return JSON.parse(row!.json);
    },
    hide: (login: string) => write(hiddenChange('UNION', login)),
    unhide: (login: string) => write(hiddenChange('EXCEPT', login)),
  };
}
