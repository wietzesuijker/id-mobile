import { getLocales } from 'expo-localization';
import { useEffect } from 'react';
import type { Api } from '../api/client';
import { isLanguage, languagesFor, type Language } from '../core/language';
import type { Store } from '../db/store';
import { starterIn } from '../starter';
import { translate } from '../sync/names';
import { RETRY_MS } from './sending';

/** The languages of the phone's settings that have species names, and English. */
export const phoneLanguages = () => languagesFor(getLocales().map((l) => l.languageTag));

/** The language for the names of species: the one chosen in the settings, or else the phone's. */
export async function namesIn(store: Store): Promise<Language> {
  const chosen = await store.setting('names');
  return isLanguage(chosen) ? chosen : phoneLanguages()[0];
}

export const starterFor = async (store: Store) => starterIn(await namesIn(store));

/** Keeps the saved names in the language that is asked for, also after the phone or the setting changed. */
export function useOneLanguage(store: Store, api: Api, online: boolean) {
  useEffect(() => {
    if (!online) return;
    let running = false;
    let notBefore = 0;
    const check = async () => {
      if (running || Date.now() < notBefore) return;
      running = true;
      try {
        let done: Language | null = null;
        for (let language = await namesIn(store); language !== done; language = await namesIn(store)) {
          await translate(store, api, language);
          done = language;
        }
      } catch {
        notBefore = Date.now() + RETRY_MS;
      }
      running = false;
    };
    void check();
    return store.subscribe(() => void check());
  }, [store, api, online]);
}
