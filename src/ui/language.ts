import { getLocales } from 'expo-localization';
import { useEffect } from 'react';
import type { Api } from '../api/client';
import { isLanguage, languagesFor, type Language } from '../core/language';
import type { Question } from '../core/question';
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

/** The set inside the app, without the photos of people who are hidden. */
export async function starterFor(store: Store) {
  const [{ taxa, questions, again }, hidden] = await Promise.all([namesIn(store).then(starterIn), store.hidden()]);
  const shown = (q: Question) => !hidden.includes(q.observation.observer);
  return { taxa, questions: questions.filter(shown), again: Object.fromEntries(Object.entries(again).filter(([, q]) => shown(q))) };
}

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
