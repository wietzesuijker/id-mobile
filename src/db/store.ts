import type { Db, Statement } from './db';
import { compare, type Agreement } from '../core/compare';
import type { PackFilter } from '../core/filter';
import { snapshot, withName } from '../core/reconcile';
import { searchable, searchWords } from '../core/search';
import type {
  ChecklistEntry, Decision, DecisionState, HoldReason, Identification, Observation, Photo, Seen, Taxon,
} from '../core/types';

export type Pack = {
  id: string;
  label: string;
  filter: PackFilter;
  blind: boolean;
  createdAt: number;
  namesReady: boolean;
  total: number;
  decided: number;
  /** Of the photos to name. */
  photosMissing: number;
  /** Photos to compare with that are still to come. Some never will, so a pack is ready without them. */
  referencesMissing: number;
};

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
};

/** Photos to be named are kept large, the ones to compare them with medium. */
export type KeptSize = 'large' | 'medium';
export type WantedPhoto = { photo: Photo; size: KeptSize };
export type Reference = { taxon: Taxon; photo: Photo; uri: string };

export type BlindPick = { pick: Taxon; existing: Taxon | null; agreement: Agreement | null };

type DecisionRow = {
  observation: string; json: string; seen: string; state: DecisionState;
  reason: HoldReason | null; detail: string | null; decided_at: number; sent_at: number | null;
  cut_off_by: string | null; cut_off_at: number | null;
};

/** How many sent names `decisions` goes back. */
export const SENT_SHOWN = 100;

const SAVE_OBSERVATION = `
  INSERT INTO observation (uuid, id, json, fetched_at) VALUES (?, ?, ?, ?)
  ON CONFLICT (uuid) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at`;

const PHOTO_IDS = `
  SELECT DISTINCT p.value ->> 'id' AS id, p.value AS json
  FROM observation o, json_each(o.json, '$.photos') p`;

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
});

/** A record left without photos leaves its packs, unless it has been decided on. */
const DROP_BARE = `DELETE FROM pack_item WHERE observation_uuid NOT IN (SELECT observation_uuid FROM decision)
  AND observation_uuid IN (SELECT uuid FROM observation WHERE json_array_length(json, '$.photos') = 0)`;

/** Notes the names being posted as cut off. Runs before they leave the state `sending`. */
const CUT_OFF = `
  INSERT INTO cut_off SELECT observation_uuid, sender, ? FROM decision
  WHERE state = 'sending' AND sender IS NOT NULL AND json ->> 'kind' = 'identify' AND observation_uuid = coalesce(?, observation_uuid)
  ON CONFLICT (observation_uuid) DO UPDATE SET login = excluded.login, at = excluded.at`;

export type Store = ReturnType<typeof createStore>;

export function createStore(db: Db, now: () => number = Date.now) {
  const listeners = new Set<() => void>();
  const write = async (...statements: Statement[]) => {
    const changed = await db.write(...statements);
    listeners.forEach((l) => l());
    return changed > 0;
  };
  const saveObservation = (o: Observation): Statement => [
    SAVE_OBSERVATION, [o.uuid, o.id, JSON.stringify(o), now()],
  ];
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

    async packs(only: string | null = null): Promise<Pack[]> {
      const rows = await db.all<{
        id: string; label: string; filter: string; blind: number; created_at: number;
        names_ready: number; total: number; decided: number; photos_missing: number; references_missing: number;
      }>(`
        SELECT q.*,
          (SELECT count(*) FROM pack_item i WHERE i.pack_id = q.id) AS total,
          (SELECT count(*) FROM pack_item i JOIN decision d USING (observation_uuid)
            WHERE i.pack_id = q.id) AS decided,
          (SELECT count(DISTINCT p.value ->> 'id')
            FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid, json_each(o.json, '$.photos') p
            WHERE i.pack_id = q.id AND p.value ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'large')) AS photos_missing,
          (SELECT count(DISTINCT c.photo ->> 'id') FROM checklist c
            WHERE c.pack_id = q.id AND c.photo ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'medium')) AS references_missing
        FROM pack q WHERE q.id = coalesce(?, q.id) ORDER BY q.created_at DESC`, [only]);
      return rows.map((r) => ({
        id: r.id, label: r.label, filter: JSON.parse(r.filter), blind: r.blind === 1,
        createdAt: r.created_at, namesReady: r.names_ready === 1,
        total: r.total, decided: r.decided, photosMissing: r.photos_missing, referencesMissing: r.references_missing,
      }));
    },

    addPack: (
      pack: { id: string; label: string; filter: PackFilter; blind: boolean },
      observations: Observation[],
    ) =>
      write(
        ['INSERT INTO pack (id, label, filter, blind, created_at) VALUES (?, ?, ?, ?, ?)',
          [pack.id, pack.label, JSON.stringify(pack.filter), pack.blind ? 1 : 0, now()]],
        // The checklist only covers common species, and a record may well be something rare.
        saveTaxa(observations.flatMap((o) => [...(o.taxon ? [o.taxon] : []), ...o.identifications.map((i) => i.taxon)])),
        ...observations.flatMap((o, i): Statement[] => [
          saveObservation(o),
          ['INSERT INTO pack_item (pack_id, observation_uuid, position) VALUES (?, ?, ?)',
            [pack.id, o.uuid, i]],
        ]),
      ),

    /** Returns the photo files nothing refers to any more, so the caller can delete them. */
    async removePack(id: string): Promise<string[]> {
      await write(
        ['DELETE FROM pack WHERE id = ?', [id]],
        [`DELETE FROM decision WHERE state = 'sent'
          AND observation_uuid NOT IN (SELECT observation_uuid FROM pack_item)`],
        [`DELETE FROM observation WHERE uuid NOT IN (SELECT observation_uuid FROM pack_item)
          AND uuid NOT IN (SELECT observation_uuid FROM decision)`],
      );
      const rows = await db.all<{ uri: string }>(
        `SELECT uri FROM photo WHERE iif(size = 'large', id NOT IN (SELECT id FROM (${PHOTO_IDS})),
          id NOT IN (SELECT photo ->> 'id' FROM checklist WHERE photo IS NOT NULL))`);
      return rows.map((r) => r.uri);
    },

    async observations(packId: string): Promise<Observation[]> {
      const rows = await db.all<{ json: string }>(
        `SELECT o.json FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid
         WHERE i.pack_id = ? ORDER BY i.position`, [packId]);
      return rows.map((r) => JSON.parse(r.json));
    },

    /** What a pack card shows: first photos already stored, undecided observations before decided ones. */
    async packPhotos(packId: string, limit = 4): Promise<string[]> {
      const rows = await db.all<{ uri: string }>(
        `SELECT p.uri FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid
         JOIN photo p ON p.id = o.json ->> '$.photos[0].id' AND p.size = 'large'
         WHERE i.pack_id = ?
         ORDER BY i.observation_uuid IN (SELECT observation_uuid FROM decision), i.position LIMIT ?`,
        [packId, limit]);
      return rows.map((r) => r.uri);
    },

    /** The photos to name come first, then the ones to compare with, commonest species first. */
    async missingPhotos(packId: string): Promise<WantedPhoto[]> {
      const toName = await db.all<{ json: string }>(
        `${PHOTO_IDS} JOIN pack_item i ON i.observation_uuid = o.uuid
         WHERE i.pack_id = ? AND p.value ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'large')
         ORDER BY i.position`, [packId]);
      const toCompare = await db.all<{ json: string }>(
        `SELECT photo AS json FROM checklist
         WHERE pack_id = ? AND photo IS NOT NULL AND photo ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'medium')
         GROUP BY photo ->> 'id' ORDER BY max(count) DESC`, [packId]);
      const want = (size: KeptSize) => (r: { json: string }): WantedPhoto => ({ photo: JSON.parse(r.json), size });
      return [...toName.map(want('large')), ...toCompare.map(want('medium'))];
    },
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
    /** Of the photos to name. */
    async photoUris(): Promise<Map<number, string>> {
      const rows = await db.all<{ id: number; uri: string }>(`SELECT id, uri FROM photo WHERE size = 'large'`);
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
        [`INSERT OR REPLACE INTO checklist (pack_id, taxon_id, count, photo)
          SELECT ?, value ->> 'id', value ->> 'count', value ->> 'photo' FROM json_each(?)`,
          [packId, JSON.stringify(entries.map((e) => ({ id: e.taxon.id, count: e.count, photo: e.photo })))]],
      ),
    /** What these taxa look like, as far as a photo of them is on this phone, from any pack. */
    async references(taxonIds: number[]): Promise<Map<number, Reference>> {
      const rows = await db.all<{ taxon: string; photo: string; uri: string }>(
        `SELECT t.json AS taxon, c.photo, p.uri FROM checklist c
         JOIN taxon t ON t.id = c.taxon_id
         JOIN photo p ON p.id = c.photo ->> 'id' AND p.size = 'medium'
         WHERE c.taxon_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(taxonIds)]);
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
        [packId, ...words.map((w) => `% ${w}%`), query.trim().toLowerCase(), ` ${words.join(' ')}%`, limit]);
      return rows.map((r) => JSON.parse(r.json));
    },

    async recentTaxa(limit = 12): Promise<Taxon[]> {
      const rows = await db.all<{ json: string }>(
        `SELECT json_extract(json, '$.taxon') AS json FROM decision
         WHERE json ->> 'kind' = 'identify' GROUP BY json_extract(json, '$.taxon.id')
         ORDER BY max(decided_at) DESC LIMIT ?`, [limit]);
      return rows.map((r) => JSON.parse(r.json));
    },
    async observation(uuid: string): Promise<Observation | null> {
      const [row] = await db.all<{ json: string }>('SELECT json FROM observation WHERE uuid = ?', [uuid]);
      return row ? JSON.parse(row.json) : null;
    },

    /** Records or replaces a decision. Like `undo` and `restore`, false means it is already on its way. */
    decide: (observation: Observation, decision: Decision) =>
      write([
        `INSERT INTO decision (observation_uuid, json, seen, state, decided_at) VALUES (?, ?, ?, 'pending', ?)
         ON CONFLICT (observation_uuid) DO UPDATE SET json = excluded.json,
           seen = json_patch(excluded.seen, json_object('sent', seen -> '$.sent')),
           state = 'pending', reason = NULL, detail = NULL, sent_at = NULL, decided_at = excluded.decided_at
         WHERE state != 'sending'`,
        [observation.uuid, JSON.stringify(decision), JSON.stringify(snapshot(observation)), now()],
      ]),
    undo: (uuid: string) =>
      write([`DELETE FROM decision WHERE observation_uuid = ? AND state IN ('pending', 'held')`, [uuid]], [DROP_BARE]),
    /** Puts back what a later decision replaced. */
    restore: (r: DecisionRecord) =>
      write([
        `UPDATE decision SET json = ?, seen = ?, state = ?, reason = ?, detail = ?, decided_at = ?, sent_at = ?
         WHERE observation_uuid = ? AND state IN ('pending', 'held')`,
        [JSON.stringify(r.decision), JSON.stringify(r.seen), r.state === 'sending' ? 'pending' : r.state, r.reason, r.detail, r.decidedAt, r.sentAt,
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
        ...(named ? [[
          `UPDATE observation SET json = json_set(json, '$.identifications', json(?), '$.taxon', json(?)) WHERE uuid = ?`,
          [JSON.stringify(named.identifications), JSON.stringify(named.taxon), uuid],
        ] satisfies Statement] : []),
        ...(settled ? [settle(uuid)] : []),
      );
    },
    hold: (
      uuid: string, reason: HoldReason, live: Observation | null, settled: boolean, detail: string | null = null,
    ) =>
      write(
        [`UPDATE decision SET state = 'held', reason = ?, detail = ? WHERE observation_uuid = ?`, [reason, detail, uuid]],
        ...(live ? [saveObservation(live)] : []),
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
    async blindTally(): Promise<Partial<Record<Agreement, number>>> {
      const rows = await db.all<{ agreement: Agreement; n: number }>(
        'SELECT agreement, count(*) AS n FROM blind_pick WHERE agreement IS NOT NULL GROUP BY agreement');
      return Object.fromEntries(rows.map((r) => [r.agreement, r.n]));
    },

    async setting(key: string): Promise<string | null> {
      const [row] = await db.all<{ value: string }>('SELECT value FROM setting WHERE key = ?', [key]);
      return row?.value ?? null;
    },
    saveSetting: (key: string, value: string) =>
      write(['INSERT OR REPLACE INTO setting VALUES (?, ?)', [key, value]]),
  };
}
