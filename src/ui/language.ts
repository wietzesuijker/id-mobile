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

/** Keeps the saved names in the language that is asked for, whatever a request that was under way still saves. */
export function useOneLanguage(store: Store, api: Api, online: boolean) {
  useEffect(() => {
    if (!online) return;
    let stopped = false;
    let running = false;
    let again = false;
    let failed: Language | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      again = true;
      if (running) return;
      running = true;
      while (again && !stopped) {
        again = false;
        let language: Language | null = null;
        try {
          language = await namesIn(store);
          if (language === failed) continue;
          await translate(store, api, language);
          failed = null;
        } catch {
          failed = language;
          clearTimeout(retry);
          if (!stopped) retry = setTimeout(() => {
            failed = null;
            void check();
          }, RETRY_MS);
        }
      }
      running = false;
    };
    void check();
    const unsubscribe = store.subscribe(() => void check());
    return () => {
      stopped = true;
      clearTimeout(retry);
      unsubscribe();
    };
  }, [store, api, online]);
}
