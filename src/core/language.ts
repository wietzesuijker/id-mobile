/**
 * Languages that iNaturalist has enough species names in: near a large city that speaks the language, they cover at least
 * 80% of the records of the 500 species seen most, as measured on 2 January 2027.
 */
export const LANGUAGES = {
  en: 'English', af: 'Afrikaans', ca: 'Català', cs: 'Čeština', da: 'Dansk', de: 'Deutsch', es: 'Español', et: 'Eesti',
  fi: 'Suomi', fr: 'Français', he: 'עברית', hr: 'Hrvatski', hu: 'Magyar', it: 'Italiano', ja: '日本語', ko: '한국어',
  lt: 'Lietuvių', lv: 'Latviešu', nb: 'Norsk', nl: 'Nederlands', pl: 'Polski', pt: 'Português', ru: 'Русский',
  sk: 'Slovenčina', sl: 'Slovenščina', sr: 'Српски', sv: 'Svenska', th: 'ไทย', tr: 'Türkçe', uk: 'Українська',
  'zh-CN': '简体中文', 'zh-TW': '繁體中文',
} as const;
export type Language = keyof typeof LANGUAGES;

export const isLanguage = (code: string | null): code is Language => code !== null && Object.hasOwn(LANGUAGES, code);

/** iNaturalist knows these only by another code. It answers any other spelling of Chinese in traditional characters. */
const OTHER_CODES: Record<string, Language> = { no: 'nb', nn: 'nb', iw: 'he' };
export const languageOf = (tag: string): string => {
  const [code = '', ...rest] = tag.split('-');
  if (code === 'zh')
    return !rest.includes('Hans') && rest.some((part) => ['Hant', 'TW', 'HK', 'MO'].includes(part)) ? 'zh-TW' : 'zh-CN';
  return OTHER_CODES[code] ?? code;
};

/** The languages someone reads that have names, in their order, with English as the last resort. */
export const languagesFor = (tags: string[]): [Language, ...Language[]] => {
  const [first = 'en', ...more] = new Set([...tags.map(languageOf).filter(isLanguage), 'en' as const]);
  return [first, ...more];
};
