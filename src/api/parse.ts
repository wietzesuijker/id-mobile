import { z } from 'zod';
import type { Observation, Photo, Taxon } from '../core/types';

const rawTaxon = z.object({
  id: z.number(),
  name: z.string(),
  rank: z.string().nullish(),
  rank_level: z.number().nullish(),
  preferred_common_name: z.string().nullish(),
  ancestor_ids: z.array(z.number()).nullish(),
});

// Search results end `ancestor_ids` with the taxon itself, /taxa/{id} does not.
const taxon = rawTaxon.transform(
  (t): Taxon => ({
    id: t.id,
    name: t.name,
    rank: t.rank ?? '',
    rankLevel: t.rank_level ?? 0,
    common: t.preferred_common_name || null,
    ancestors: (t.ancestor_ids ?? []).filter((id) => id !== t.id),
  }),
);

const photo = z
  .object({ id: z.number(), url: z.string(), attribution: z.string().nullish() })
  .transform(
    (p): Photo => ({
      id: p.id,
      template: p.url.replace(/\/square\.(\w+)/, '/{size}.$1'),
      attribution: p.attribution ?? '',
    }),
  );

export const observation = z
  .object({
    id: z.number(),
    uuid: z.guid(),
    observed_on: z.string().nullish(),
    place_guess: z.string().nullish(),
    obscured: z.boolean().nullish(),
    description: z.string().nullish(),
    quality_grade: z.enum(['casual', 'needs_id', 'research']),
    prefers_community_taxon: z.boolean().nullish(),
    user: z.object({ login: z.string(), prefers_community_taxa: z.boolean().nullish() }),
    taxon: taxon.nullish(),
    community_taxon: taxon.nullish(),
    photos: z.array(photo).nullish(),
    identifications: z
      .array(
        z.object({
          uuid: z.string(),
          current: z.boolean(),
          disagreement: z.boolean().nullish(),
          created_at: z.string(),
          body: z.string().nullish(),
          user: z.object({ login: z.string() }),
          taxon: taxon.nullish(),
        }),
      )
      .nullish(),
  })
  .transform((o): Observation => {
    // Observers can opt out of the community taxon; iNaturalist then compares IDs with the community's.
    const optedOut =
      o.prefers_community_taxon === false ||
      (o.user.prefers_community_taxa === false && o.prefers_community_taxon == null);
    return {
      id: o.id,
      uuid: o.uuid,
      observedOn: o.observed_on ?? null,
      place: o.place_guess ?? null,
      obscured: o.obscured ?? false,
      notes: o.description || null,
      observer: o.user.login,
      grade: o.quality_grade,
      taxon: (optedOut ? (o.community_taxon ?? o.taxon) : o.taxon) ?? null,
      photos: o.photos ?? [],
      identifications: (o.identifications ?? []).flatMap((i) => i.taxon ? [{
        uuid: i.uuid,
        login: i.user.login,
        taxon: i.taxon,
        current: i.current,
        disagreement: i.disagreement ?? false,
        createdAt: i.created_at,
        body: i.body || null,
      }] : []),
    };
  });

/** Each result is read on its own, so that one this version cannot read does not hide the rest. */
const results = <T extends z.ZodType>(item: T) =>
  z.object({
    total_results: z.number(),
    results: z.array(z.unknown()).transform((all, context) => {
      const read = all.flatMap((raw): z.output<T>[] => {
        const one = item.safeParse(raw);
        return one.success ? [one.data] : [];
      });
      if (read.length === 0 && all.length > 0) context.addIssue('None of the results could be read');
      return read;
    }),
  });

export const packPage = results(observation);
/** Only the ids, so that a record that cannot be read is told apart from one that is gone. */
export const observationsPage = results(z.looseObject({ id: z.number() }));
export const taxaPage = results(taxon);
export const checklistPage = results(z.object({ count: z.number(), taxon }));
export const placesPage = results(
  z.object({ place: z.object({ id: z.number(), display_name: z.string() }).nullish() }),
);
export const mePage = results(z.object({ id: z.number(), login: z.string() }));

const TAXON = '(id:!t,name:!t,rank:!t,rank_level:!t,preferred_common_name:!t,ancestor_ids:!t)';
export const FIELDS = {
  taxon: TAXON,
  checklist: `(count:!t,taxon:${TAXON})`,
  place: '(place:(id:!t,display_name:!t))',
  me: '(id:!t,login:!t)',
  observation:
    `(id:!t,uuid:!t,observed_on:!t,place_guess:!t,obscured:!t,description:!t,quality_grade:!t,` +
    `prefers_community_taxon:!t,user:(login:!t,prefers_community_taxa:!t),taxon:${TAXON},` +
    `community_taxon:${TAXON},photos:(id:!t,url:!t,attribution:!t),identifications:(uuid:!t,` +
    `current:!t,disagreement:!t,created_at:!t,body:!t,user:(login:!t),taxon:${TAXON}))`,
};
