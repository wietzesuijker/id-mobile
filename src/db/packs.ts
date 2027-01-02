import type { Db, Statement } from './db';
import type { Held, PackFilter, PackKind } from '../core/filter';
import type { Answer } from '../core/learn';
import { matches, speciesOf } from '../core/practice';
import type { ChecklistEntry, Observation, Photo, Taxon } from '../core/types';

export type Pack = {
  id: string;
  label: string;
  filter: PackFilter;
  kind: PackKind;
  blind: boolean;
  createdAt: number;
  /** When its records were last read from iNaturalist, other than to add some. */
  readAt: number;
  namesReady: boolean;
  /** Nothing more to fetch for it. Always so for packs from before they went on. */
  exhausted: boolean;
  total: number;
  /** Named or passed, or for practice answered. */
  decided: number;
  /** Of the photos to name. */
  photosMissing: number;
  /** Photos to compare with that are still to come, for the records not yet decided. Some never will. */
  referencesMissing: number;
  /** Undecided records whose nearby species have not been looked up. */
  nearbyMissing: number;
};

/** Photos to be named are kept large, the ones to compare them with medium. */
export type KeptSize = 'large' | 'medium';
export type WantedPhoto = { photo: Photo; size: KeptSize };

/** The species recorded around one record, commonest first. `uri` is the photo on this phone, once it is. */
export type Nearby = { radiusKm: number; species: (ChecklistEntry & { uri: string | null })[] };
export type PracticeAnswer = { pick: Taxon | null; matched: boolean; species: Taxon; at: number };

export const saveObservation = (o: Observation, at: number): Statement => [
  `INSERT INTO observation (uuid, id, json, fetched_at) VALUES (?, ?, ?, ?)
   ON CONFLICT (uuid) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at`,
  [o.uuid, o.id, JSON.stringify(o), at],
];

export const PHOTO_IDS = `
  SELECT DISTINCT p.value ->> 'id' AS id, p.value AS json
  FROM observation o, json_each(o.json, '$.photos') p`;

/** Whether item `i` of pack `q` is done with: answered in a practice feed, else named or passed. */
const DONE = `iif(q.kind = 'practice',
  i.observation_uuid IN (SELECT observation_uuid FROM practice),
  i.observation_uuid IN (SELECT observation_uuid FROM decision))`;
/** The logins of the people whose records are not shown, as a JSON list. */
export const HIDDEN = `coalesce((SELECT value FROM setting WHERE key = 'hidden-people'), '[]')`;
/**
 * Whether item `i` may be shown. Only what is shown asks this: a feed keeps the records of someone hidden,
 * so that they come back with them, and so that its next batch goes on after them.
 */
const SHOWN = `i.observation_uuid NOT IN
  (SELECT uuid FROM observation WHERE json ->> '$.observer' IN (SELECT value FROM json_each(${HIDDEN})))`;
const ITEMS = `pack_item i JOIN pack q ON q.id = i.pack_id`;
/** The records of a pack in order: all of them, or the first undecided ones. Takes the pack, "all" and a limit. */
const DUE = `(SELECT i.observation_uuid, i.position FROM ${ITEMS}
  WHERE i.pack_id = ? AND ${SHOWN} AND (? OR NOT ${DONE}) ORDER BY i.position LIMIT ?)`;
/** Neither named, passed nor picked for. `uuid` is the column that says which record. */
const unanswered = (uuid: string) => `${uuid} NOT IN (SELECT observation_uuid FROM decision)
  AND ${uuid} NOT IN (SELECT observation_uuid FROM blind_pick)`;
const FAMILY = 30;
const HAS_MEDIUM = `(SELECT id FROM photo WHERE size = 'medium')`;

type Tools = {
  write(...statements: Statement[]): Promise<boolean>;
  saveTaxa(taxa: Taxon[]): Statement;
  now(): number;
};

export const namesOn = (o: Observation) => [...(o.taxon ? [o.taxon] : []), ...o.identifications.map((i) => i.taxon)];

/** Packs, what they hold and what practice has taught. The part of the store that knows no decision from inside. */
export function packQueries(db: Db, { write, saveTaxa, now }: Tools) {
  const append = (packId: string, o: Observation): Statement[] => [
    saveObservation(o, now()),
    [`INSERT OR IGNORE INTO pack_item (pack_id, observation_uuid, position)
      SELECT ?, ?, coalesce(max(position), -1) + 1 FROM pack_item WHERE pack_id = ?`, [packId, o.uuid, packId]],
  ];
  /** Practice asks more of the nearby species than naming does, and a record without a location was saved with none. */
  const lookAgain = (packId: string, fresh: Observation[]): Statement => [
    `DELETE FROM nearby WHERE observation_uuid IN (SELECT value ->> 'uuid' FROM json_each(?)
       WHERE (SELECT kind FROM pack WHERE id = ?) = 'practice' OR (value ->> 'located' AND nearby.json = '[]'))`,
    [JSON.stringify(fresh.map((o) => ({ uuid: o.uuid, located: Boolean(o.location) }))), packId],
  ];
  const parsed = async <T>(sql: string, params: (string | number | null)[]): Promise<T[]> =>
    (await db.all<{ json: string }>(sql, params)).map((r) => JSON.parse(r.json));

  return {
    async packs(only: string | null = null): Promise<Pack[]> {
      const rows = await db.all<{
        id: string; label: string; filter: string; kind: PackKind; blind: number; created_at: number; read_at: number | null;
        names_ready: number; exhausted: number; total: number; decided: number;
        photos_missing: number; references_missing: number; nearby_missing: number;
      }>(`
        SELECT q.*,
          (SELECT count(*) FROM pack_item i WHERE i.pack_id = q.id AND ${SHOWN}) AS total,
          (SELECT count(*) FROM pack_item i WHERE i.pack_id = q.id AND ${SHOWN} AND ${DONE}) AS decided,
          (SELECT count(DISTINCT p.value ->> 'id')
            FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid, json_each(o.json, '$.photos') p
            WHERE i.pack_id = q.id AND ${SHOWN} AND p.value ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'large')) AS photos_missing,
          (SELECT count(DISTINCT e.value ->> '$.photo.id')
            FROM pack_item i JOIN nearby n USING (observation_uuid), json_each(n.json) e
            WHERE i.pack_id = q.id AND ${SHOWN} AND NOT ${DONE} AND e.value ->> '$.photo.id' NOT IN ${HAS_MEDIUM}) AS references_missing,
          (SELECT count(*) FROM pack_item i WHERE i.pack_id = q.id AND ${SHOWN} AND NOT ${DONE}
            AND i.observation_uuid NOT IN (SELECT observation_uuid FROM nearby)) AS nearby_missing
        FROM pack q WHERE q.id = coalesce(?, q.id) ORDER BY q.created_at DESC`, [only]);
      return rows.map((r) => ({
        id: r.id, label: r.label, filter: JSON.parse(r.filter), kind: r.kind, blind: r.blind === 1,
        createdAt: r.created_at, readAt: r.read_at ?? r.created_at, namesReady: r.names_ready === 1, exhausted: r.exhausted === 1,
        total: r.total, decided: r.decided, photosMissing: r.photos_missing,
        referencesMissing: r.references_missing, nearbyMissing: r.nearby_missing,
      }));
    },

    /** A pack with no records is a feed still to be filled. */
    addPack: (
      pack: { id: string; label: string; filter: PackFilter; blind: boolean; kind?: PackKind },
      observations: Observation[] = [],
    ) =>
      write(
        ['INSERT INTO pack (id, label, filter, blind, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [pack.id, pack.label, JSON.stringify(pack.filter), pack.blind ? 1 : 0, pack.kind ?? 'identify', now()]],
        // The checklist only covers common species, and a record may well be something rare.
        saveTaxa(observations.flatMap(namesOn)),
        ...observations.flatMap((o) => append(pack.id, o)),
      ),

    /** Puts records at the end of a feed and returns how many were new to it. Practice never asks or rejects the same one twice. */
    async addRecords(packId: string, observations: Observation[]): Promise<number> {
      const known = await db.all<{ uuid: string }>(
        `SELECT observation_uuid AS uuid FROM pack_item WHERE pack_id = ?
         UNION SELECT observation_uuid FROM rejected WHERE pack_id = ?
         UNION SELECT observation_uuid FROM practice WHERE (SELECT kind FROM pack WHERE id = ?) = 'practice'`, [packId, packId, packId]);
      const have = new Set(known.map((k) => k.uuid));
      const fresh = observations.filter((o) => !have.has(o.uuid) && o.photos.length > 0);
      if (fresh.length > 0) await write(saveTaxa(fresh.flatMap(namesOn)), ...fresh.flatMap((o) => append(packId, o)), lookAgain(packId, fresh));
      return fresh.length;
    },
    /** The lowest and highest record id in a feed, which is where its next batch goes on. */
    async held(packId: string): Promise<Held | null> {
      const [row] = await db.all<{ min: number | null; max: number | null }>(
        `SELECT min(o.id) AS min, max(o.id) AS max FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid
         WHERE i.pack_id = ?`, [packId]);
      return row && row.min !== null && row.max !== null ? { min: row.min, max: row.max } : null;
    },
    exhaust: (packId: string) => write(['UPDATE pack SET exhausted = 1 WHERE id = ?', [packId]]),
    dropRecord: (packId: string, uuid: string) =>
      write(
        ['DELETE FROM pack_item WHERE pack_id = ? AND observation_uuid = ?', [packId, uuid]],
        // The feed can have been removed meanwhile.
        ['INSERT OR IGNORE INTO rejected SELECT id, ? FROM pack WHERE id = ?', [uuid, packId]],
      ),

    /** The records of a naming feed that nobody answered here, in its order. */
    unanswered: (packId: string) =>
      parsed<Observation>(
        `SELECT o.json FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid
         WHERE i.pack_id = ? AND ${unanswered('o.uuid')} ORDER BY i.position`, [packId]),
    /** Saves a later reading of those records. `done` leave the feed for good. One answered meanwhile is left alone. */
    freshen(packId: string, kept: Observation[], done: string[]) {
      const uuids = JSON.stringify(done);
      return write(
        ['UPDATE pack SET read_at = ? WHERE id = ?', [now(), packId]],
        saveTaxa(kept.flatMap(namesOn)),
        ...kept.map((o): Statement => [
          `UPDATE observation SET json = ?, fetched_at = ? WHERE uuid = ? AND ${unanswered('uuid')}`, [JSON.stringify(o), now(), o.uuid]]),
        [`INSERT OR IGNORE INTO rejected SELECT pack_id, observation_uuid FROM pack_item
          WHERE pack_id = ? AND observation_uuid IN (SELECT value FROM json_each(?)) AND ${unanswered('observation_uuid')}`, [packId, uuids]],
        [`DELETE FROM pack_item
          WHERE pack_id = ? AND observation_uuid IN (SELECT value FROM json_each(?)) AND ${unanswered('observation_uuid')}`, [packId, uuids]],
      );
    },

    /** Removes one pack, or all of them for null. Names still to send and practice answers stay. Returns the photo files nothing refers to any more, so the caller can delete them. */
    async removePack(id: string | null): Promise<string[]> {
      await write(
        ['DELETE FROM pack WHERE id = coalesce(?, id)', [id]],
        [`DELETE FROM decision WHERE state = 'sent'
          AND observation_uuid NOT IN (SELECT observation_uuid FROM pack_item)`],
      );
      return this.sweep();
    },
    /** Forgets records that no feed or name needs any more, and returns the photo files nothing refers to. */
    async sweep(): Promise<string[]> {
      await write(
        [`DELETE FROM observation WHERE uuid NOT IN (SELECT observation_uuid FROM pack_item)
          AND uuid NOT IN (SELECT observation_uuid FROM decision)`],
        ['DELETE FROM nearby WHERE observation_uuid NOT IN (SELECT observation_uuid FROM pack_item)'],
      );
      const rows = await db.all<{ uri: string }>(
        `SELECT uri FROM photo WHERE iif(size = 'large', id NOT IN (SELECT id FROM (${PHOTO_IDS})),
          id NOT IN (SELECT photo ->> 'id' FROM checklist WHERE photo IS NOT NULL)
          AND id NOT IN (SELECT e.value ->> '$.photo.id' FROM nearby n, json_each(n.json) e WHERE e.value ->> '$.photo.id' IS NOT NULL))`);
      return rows.map((r) => r.uri);
    },

    observations: (packId: string) =>
      parsed<Observation>(
        `SELECT o.json FROM pack_item i JOIN observation o ON o.uuid = i.observation_uuid
         WHERE i.pack_id = ? AND ${SHOWN} ORDER BY i.position`, [packId]),

    /** What a pack card shows: first photos already stored, undecided observations before decided ones. */
    async packPhotos(packId: string, limit = 4): Promise<string[]> {
      const rows = await db.all<{ uri: string }>(
        `SELECT p.uri FROM ${ITEMS} JOIN observation o ON o.uuid = i.observation_uuid
         JOIN photo p ON p.id = o.json ->> '$.photos[0].id' AND p.size = 'large'
         WHERE i.pack_id = ? AND ${SHOWN} ORDER BY ${DONE}, i.position LIMIT ?`, [packId, limit]);
      return rows.map((r) => r.uri);
    },

    /**
     * The photos to name come first, then the ones to compare with, both in the order of the feed.
     * With `ahead`, only what the next so many undecided records need.
     */
    async missingPhotos(packId: string, ahead?: number): Promise<WantedPhoto[]> {
      const toName = await parsed<Photo>(
        `${PHOTO_IDS} JOIN ${DUE} i ON i.observation_uuid = o.uuid
         WHERE p.value ->> 'id' NOT IN (SELECT id FROM photo WHERE size = 'large')
         ORDER BY i.position`, [packId, ahead === undefined ? 1 : 0, ahead ?? -1]);
      const toCompare = await parsed<Photo>(
        `SELECT e.value -> 'photo' AS json FROM ${DUE} i JOIN nearby n USING (observation_uuid), json_each(n.json) e
         WHERE e.value -> 'photo' != 'null' AND e.value ->> '$.photo.id' NOT IN ${HAS_MEDIUM}
         GROUP BY e.value ->> '$.photo.id' ORDER BY min(i.position), max(e.value ->> 'count') DESC`, [packId, 0, ahead ?? -1]);
      return [
        ...toName.map((photo): WantedPhoto => ({ photo, size: 'large' })),
        ...toCompare.map((photo): WantedPhoto => ({ photo, size: 'medium' })),
      ];
    },

    /** The undecided records of a pack whose nearby species are still to be looked up, in its order. */
    withoutNearby: (packId: string) =>
      parsed<Observation>(
        `SELECT o.json FROM ${DUE} i JOIN observation o ON o.uuid = i.observation_uuid
         WHERE i.observation_uuid NOT IN (SELECT observation_uuid FROM nearby) ORDER BY i.position`, [packId, 0, -1]),
    /** A row means "looked up", also when nothing was found. Its taxa can then be found by name offline. */
    saveNearby: (uuid: string, entries: ChecklistEntry[], radiusKm: number) =>
      write(
        ['INSERT OR REPLACE INTO nearby (observation_uuid, json, radius, fetched_at) VALUES (?, ?, ?, ?)',
          [uuid, JSON.stringify(entries), radiusKm, now()]],
        saveTaxa(entries.map((e) => e.taxon)),
      ),
    /** Null until a record has been looked up. */
    async nearby(uuid: string): Promise<Nearby | null> {
      const [row] = await db.all<{ json: string; radius: number; uris: string }>(
        `SELECT n.json, n.radius, (SELECT json_group_object(p.id, p.uri) FROM photo p WHERE p.size = 'medium'
           AND p.id IN (SELECT e.value ->> '$.photo.id' FROM json_each(n.json) e)) AS uris
         FROM nearby n WHERE n.observation_uuid = ?`, [uuid]);
      if (!row) return null;
      const uris: Record<string, string> = JSON.parse(row.uris);
      const entries: ChecklistEntry[] = JSON.parse(row.json);
      return { radiusKm: row.radius, species: entries.map((e) => ({ ...e, uri: (e.photo && uris[e.photo.id]) ?? null })) };
    },

    /**
     * Records what was picked for a record whose name is settled, or null for "show me", and from how many
     * species. Never sent anywhere. The first answer to a record stands.
     */
    async practise(observation: Observation, pick: Taxon | null, choices: number): Promise<{ matched: boolean; species: Taxon } | null> {
      const community = observation.taxon;
      if (!community) return null;
      const ancestors = await parsed<Taxon>(
        'SELECT json FROM taxon WHERE id IN (SELECT value FROM json_each(?))', [JSON.stringify(community.ancestors)]);
      const species = speciesOf(community, ancestors);
      const matched = pick !== null && matches(pick, community, species);
      await write([
        `INSERT OR IGNORE INTO practice (observation_uuid, pick, matched, at, species_id, species, family_id, choices)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [observation.uuid, pick && JSON.stringify(pick), matched ? 1 : 0, now(), species.id, JSON.stringify(species),
          ancestors.find((a) => a.rankLevel === FAMILY)?.id ?? null, choices],
      ]);
      return { matched, species };
    },
    /** Every practice answer, or those of one family, oldest first, in the form `core/learn` judges them by. */
    async practiceAnswers(familyId: number | null = null): Promise<Answer[]> {
      const rows = await db.all<{ species: number; family: number | null; pick: number | null; matched: number; of: number }>(
        `SELECT species_id AS species, family_id AS family, pick ->> 'id' AS pick, matched, choices AS of
         FROM practice WHERE ? IS NULL OR family_id = ? ORDER BY at, observation_uuid`, [familyId, familyId]);
      return rows.map((r) => ({ ...r, matched: r.matched === 1 }));
    },
    async practiceAnswer(uuid: string): Promise<PracticeAnswer | null> {
      const [row] = await db.all<{ pick: string | null; matched: number; species: string; at: number }>(
        'SELECT pick, matched, species, at FROM practice WHERE observation_uuid = ?', [uuid]);
      return row ? { pick: row.pick && JSON.parse(row.pick), matched: row.matched === 1, species: JSON.parse(row.species), at: row.at } : null;
    },
    /** How practice went in one feed, or over all time for null, which counts feeds since removed too. */
    async practiceTally(packId: string | null = null): Promise<{ answered: number; matched: number }> {
      const [row] = await db.all<{ answered: number; matched: number }>(
        `SELECT count(*) AS answered, total(matched) AS matched FROM practice
         WHERE ? IS NULL OR observation_uuid IN (SELECT observation_uuid FROM pack_item WHERE pack_id = ?)`, [packId, packId]);
      return row ?? { answered: 0, matched: 0 };
    },
    /** The species matched so far, the latest first. `asked` counts the misses too. */
    async practiceSpecies(): Promise<{ taxon: Taxon; matched: number; asked: number; last: number }[]> {
      const rows = await db.all<{ species: string; matched: number; asked: number; last: number }>(
        `SELECT species, total(matched) AS matched, count(*) AS asked, max(iif(matched, at, NULL)) AS last
         FROM practice GROUP BY species_id HAVING total(matched) > 0 ORDER BY last DESC`);
      return rows.map((r) => ({ taxon: JSON.parse(r.species), matched: r.matched, asked: r.asked, last: r.last }));
    },
  };
}
