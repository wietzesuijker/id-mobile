import type { Api } from '../api/client';
import type { Language } from '../core/language';
import type { Store } from '../db/store';
import { TAXA_PER_REQUEST } from './download';

/**
 * Puts the names that came in another language into `language`. Names someone gave stay as they were. Throws what
 * stopped it, and then the next call starts again.
 */
export async function translate(store: Store, api: Api, language: Language) {
  if ((await store.setting('names-saved-in') ?? 'en') === language) return;
  const ids = await store.knownTaxa();
  for (let i = 0; i < ids.length; i += TAXA_PER_REQUEST) await store.saveTaxa(await api.taxa(ids.slice(i, i + TAXA_PER_REQUEST)));
  await store.renameRecords();
  await store.saveSetting('names-saved-in', language);
}
