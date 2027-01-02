import { getLocales } from 'expo-localization';
import { languageOf } from '../core/language';
import { en, type Text } from './en';
import { es } from './es';
import { fr } from './fr';

const CATALOGUES = { en, es, fr } satisfies Record<string, Text>;
type TextLanguage = keyof typeof CATALOGUES;

const has = (code: string): code is TextLanguage => Object.hasOwn(CATALOGUES, code);
/** The language for the app's own text: the first of the phone's that has one, else English. */
export const pick = (tags: string[]): TextLanguage => tags.map(languageOf).find(has) ?? 'en';

const tags = getLocales().map((l) => l.languageTag);
/** Chosen once. The layout starts the app again when the phone changes to another of these languages. */
export const textLanguage = pick(tags);
export const text: Text = CATALOGUES[textLanguage];
/** The phone's own form of that language, because British and American dates differ. */
export const dateLanguage = tags.find((tag) => languageOf(tag) === textLanguage) ?? textLanguage;
