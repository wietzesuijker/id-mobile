import { languagesFor } from '../../src/core/language';

test.each([
  [['fr-CA'], ['fr', 'en']],
  [['nl-NL', 'en-GB', 'de-DE', 'nl-BE'], ['nl', 'en', 'de']],
  [['nn-NO'], ['nb', 'en']],
  [['iw-IL'], ['he', 'en']],
  [['zh-Hans-CN'], ['zh-CN', 'en']],
  [['zh'], ['zh-CN', 'en']],
  [['zh-Hant-HK', 'zh-TW'], ['zh-TW', 'en']],
  [['zh-Hans-HK'], ['zh-CN', 'en']],
  // iNaturalist has too few names in these.
  [['hi-IN', 'is-IS'], ['en']],
  [['constructor'], ['en']],
  [[], ['en']],
])('a phone in %j gets names in %j', (tags, languages) => {
  expect(languagesFor(tags)).toEqual(languages);
});
