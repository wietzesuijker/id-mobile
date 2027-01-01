// Makes the starter round from records chosen by eye: node scripts/starter.mjs <folder for downloads>
// Needs ImageMagick. What is already in the folder is not asked for again.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIELDS, observation, taxaPage } from '../src/api/parse.ts';

// Each pair is [record, photo]. The choices are in the order they are shown.
const SETS = [
  { first: [123112776, 208522183], again: [224324428, 397571593], choices: {
    'Equus quagga': [24376711, 37689807], 'Equus grevyi': [223619418, 396247179] } },
  { first: [78187993, 127926235], again: [327308365, 592948803], choices: {
    'Ara macao': [222129092, 393441323], 'Ara chloropterus': [327308371, 592949099] } },
  { first: [293034376, 527384659], again: [303861760, 547673609], choices: {
    'Danaus plexippus': [320078727, 578663175], 'Limenitis archippus': [6323032, 7988864] } },
  { first: [71458006, 116343680], again: [112504891, 190032452], choices: {
    'Alligator mississippiensis': [166169637, 287729504], 'Crocodylus acutus': [1811753, 2197210] } },
  { first: [114739787, 193715532], again: [56704775, 90381729], choices: {
    'Fratercula corniculata': [2507194, 2816192], 'Fratercula arctica': [289718369, 521111435],
    'Alca torda': [32693782, 51296932], 'Fratercula cirrhata': [301634590, 543553919] } },
  { first: [334382481, 607221111], again: [253224587, 453366758], choices: {
    'Amanita caesarea': [61648645, 98671400], 'Amanita rubescens': [420323806, 774798060],
    'Amanita pantherina': [194603394, 342115533], 'Amanita muscaria': [97332092, 161856644] } },
  { first: [401435306, 736803263], again: [42065268, 66762074], choices: {
    'Spheniscus mendiculus': [254114485, 455100152], 'Spheniscus humboldti': [141121355, 241680765],
    'Spheniscus magellanicus': [105252011, 176556617], 'Spheniscus demersus': [194135017, 341162853] } },
  { first: [70727762, 115033399], again: [149164664, 256992481], choices: {
    'Leucojum vernum': [339276004, 617155767], 'Convallaria majalis': [16005169, 23968701],
    'Galanthus nivalis': [103014085, 172320074], 'Leucojum aestivum': [266937299, 479647717] } },
];

const LICENCES = { cc0: 'CC0 1.0', 'cc-by': 'CC BY 4.0' };
const PHOTO_HOST = 'https://inaturalist-open-data.s3.amazonaws.com/';
const RECORD = 1000;
const REFERENCE = 480;
const SPECIES = 10;

const downloads = process.argv[2];
if (!downloads) throw new Error('Name a folder for the downloads');
mkdirSync(downloads, { recursive: true });
const inRepo = (path) => join(import.meta.dirname, '..', path);
const need = (ok, problem) => { if (!ok) throw new Error(problem); };

async function download(url, file, pause) {
  const path = join(downloads, file);
  while (!existsSync(path)) {
    const response = await fetch(url, { headers: { 'User-Agent': 'photo-quiz-build/1.0' } });
    need(response.ok || response.status === 429, `${response.status} for ${url}`);
    if (response.ok) writeFileSync(path, Buffer.from(await response.arrayBuffer()));
    await new Promise((done) => setTimeout(done, response.ok ? pause : 90_000));
  }
  return path;
}

async function byId(what, ids, fields) {
  const found = new Map();
  for (let at = 0; at < ids.length; at += 30) {
    const some = ids.slice(at, at + 30);
    const query = new URLSearchParams({ id: some.join(','), per_page: '30', fields });
    const path = await download(`https://api.inaturalist.org/v2/${what}?${query}`, `${what}-${some.join('-').slice(0, 200)}.json`, 1600);
    const answer = JSON.parse(readFileSync(path, 'utf8'));
    for (const result of what === 'taxa' ? taxaPage.parse(answer).results : answer.results) found.set(result.id, result);
  }
  for (const id of ids) need(found.has(id), `No answer for ${what} ${id}`);
  return found;
}

const wanted = SETS.flatMap((s) => [s.first, s.again, ...Object.values(s.choices)]);
const answers = await byId('observations', wanted.map(([id]) => id),
  FIELDS.observation.replace('photos:(', 'photos:(license_code:!t,'));
const records = new Map([...answers].map(([id, raw]) => [id, observation.parse(raw)]));
const taxa = await byId('taxa',
  [...new Set([...records.values()].flatMap((r) => [r.taxon.id, ...r.taxon.ancestors]))].sort((a, b) => a - b), FIELDS.taxon);

const colours = {};
const sources = [];
rmSync(inRepo('assets/starter'), { recursive: true, force: true });
mkdirSync(inRepo('assets/starter'), { recursive: true });

/** Checks a record and its photo, and stores the photo. */
async function use([id, photoId], name, side) {
  const record = records.get(id);
  const isNamed = (taxon) => [taxon.id, ...taxon.ancestors].some((t) => taxa.get(t)?.name === name && taxa.get(t).rankLevel === SPECIES);
  need(record.grade === 'research' && isNamed(record.taxon), `${id} is not a research grade ${name}`);
  const names = record.identifications.filter((i) => i.current);
  need(names.length >= 3 && names.every((i) => isNamed(i.taxon)), `Not everybody agrees that ${id} is a ${name}`);
  const photo = record.photos.find((p) => p.id === photoId);
  const licence = LICENCES[answers.get(id).photos.find((p) => p.id === photoId)?.license_code];
  need(photo && licence && photo.template.startsWith(PHOTO_HOST), `Photo ${photoId} of ${id} is not free to use`);

  const original = await download(photo.template.replace('{size}', 'large'), `${photoId}.image`, 200);
  const file = inRepo(`assets/starter/${photoId}.webp`);
  execFileSync('magick', [original, '-resize', `${side}x${side}>`, '+profile', '!icc,*', '-quality', '72', file]);
  // shortcut: a Display P3 photo is averaged in its own space, a few steps off sRGB, convert it if a photo ever looks wrong.
  const mean = execFileSync('magick', [file, '-alpha', 'off', '-resize', '1x1!', '-depth', '8', '-format', '%[hex:u.p{0,0}]', 'info:']);
  colours[photoId] = `#${mean.toString().slice(0, 6).toLowerCase()}`;
  sources.push(`| ${photoId}.webp | ${name} | https://www.inaturalist.org/observations/${id} | ${record.observer} | ${photo.attribution} | ${licence} |`);
  return { record, photo };
}

/** Only the photo that was chosen, and nothing that people wrote. */
const question = ({ record, photo }) => ({
  ...record, photos: [photo], notes: null, comments: [],
  identifications: record.identifications.map((i) => ({ ...i, body: null })),
});

const sets = [];
for (const { first, again, choices } of SETS) {
  const names = Object.keys(choices);
  const idOf = (name) => [...taxa.values()].find((t) => t.name === name && t.rankLevel === SPECIES).id;
  const { taxon } = records.get(first[0]);
  const right = names.find((name) => [taxon.id, ...taxon.ancestors].includes(idOf(name)));
  need(right, `The answer to ${first[0]} is not among its choices`);
  const set = { species: idOf(right), first: question(await use(first, right, RECORD)), again: question(await use(again, right, RECORD)), choices: [] };
  for (const name of names) set.choices.push({ id: idOf(name), photo: (await use(choices[name], name, REFERENCE)).photo });
  sets.push(set);
}

writeFileSync(inRepo('src/starter/data.json'), `${JSON.stringify({ sets, taxa: [...taxa.values()], colours })}\n`);
writeFileSync(inRepo('src/starter/photos.ts'), `// Made by scripts/starter.mjs.
export const starterPhotos: Record<number, number> = {
${Object.keys(colours).map((id) => `  ${id}: require('../../assets/starter/${id}.webp'),\n`).join('')}};
`);
writeFileSync(inRepo('assets/starter/SOURCES.md'), `# Sources of the starter photos

Made by \`scripts/starter.mjs\`. Every photo comes from iNaturalist and was only made smaller and saved as webp.

CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
CC BY 4.0: https://creativecommons.org/licenses/by/4.0/

| File | Shows | Record | Observer | Credit | Licence |
| --- | --- | --- | --- | --- | --- |
${sources.join('\n')}
`);
