// Asks iNaturalist for the names in the starter round in every language the app offers: node scripts/starter-names.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { LANGUAGES } from '../src/core/language.ts';

const at = (file) => new URL(`../src/starter/${file}`, import.meta.url);
const { taxa } = JSON.parse(readFileSync(at('data.json'), 'utf8'));
const ids = taxa.map((t) => t.id);
const names = {};
for (const locale of Object.keys(LANGUAGES).filter((l) => l !== 'en')) {
  names[locale] = {};
  for (let from = 0; from < ids.length; from += 30) {
    const some = ids.slice(from, from + 30);
    const query = new URLSearchParams({ id: some.join(','), per_page: '30', locale, fields: '(id:!t,preferred_common_name:!t)' });
    const response = await fetch(`https://api.inaturalist.org/v2/taxa?${query}`, { headers: { 'User-Agent': 'photo-quiz-build/1.0' } });
    if (!response.ok) throw new Error(`${response.status} for ${locale}`);
    for (const t of (await response.json()).results) if (t.preferred_common_name) names[locale][t.id] = t.preferred_common_name;
    await new Promise((done) => setTimeout(done, 1_600));
  }
  console.log(locale, Object.keys(names[locale]).length);
}
writeFileSync(at('names.json'), `${JSON.stringify(names)}\n`);
