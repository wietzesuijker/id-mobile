import type { Api } from '../api/client';
import type { Language } from '../core/language';
import type { Store } from '../db/store';
import { TAXA_PER_REQUEST } from './download';

/**
 * Puts the names that came in another language into `language`. Names someone gave stay as they were. Throws what
 * stopped it, and the next call goes on from there.
 */
export async function translate(store: Store, api: Api, language: Language) {
  const ids = await store.taxaNotIn(language);
  if (ids.length === 0 && (await store.setting('names-saved-in') ?? 'en') === language) return;
  // Until the records are done too, no language counts as saved.
  await store.saveSetting('names-saved-in', '');
  for (let i = 0; i < ids.length; i += TAXA_PER_REQUEST) {
    const asked = ids.slice(i, i + TAXA_PER_REQUEST);
    const found = await api.taxa(asked, language);
    const gone = (await store.taxa(asked)).filter((t) => !found.some((f) => f.id === t.id));
    // A taxon that iNaturalist no longer knows keeps its name, and is not asked for again.
    await store.saveTaxa([...found, ...gone].map((t) => ({ ...t, language })));
  }
  await store.renameRecords();
  await store.saveSetting('names-saved-in', language);
}
