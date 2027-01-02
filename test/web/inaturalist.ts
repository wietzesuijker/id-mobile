import initSqlJs from 'sql.js';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { expect, test as base } from '@playwright/test';

/** A stand-in for iNaturalist that answers in its wire format and remembers what it was sent. */

type RawTaxon = ReturnType<typeof taxon>;
type RawId = ReturnType<typeof named>;

const taxon = (id: number, name: string, rank: string, rank_level: number, common: string, parents: number[]) => ({
  id, name, rank, rank_level, preferred_common_name: common, ancestor_ids: [...parents, id],
});
export const wasps = taxon(2, 'Vespidae', 'family', 30, 'Hornets and Paper Wasps', [1]);
export const ground = taxon(3, 'Vespula', 'genus', 20, 'Ground Yellowjackets', [1, 2]);
export const german = taxon(4, 'Vespula germanica', 'species', 10, 'German Yellowjacket', [1, 2, 3]);
export const common = taxon(5, 'Vespula vulgaris', 'species', 10, 'Common Yellowjacket', [1, 2, 3]);
export const hoverfly = taxon(9, 'Eristalis tenax', 'species', 10, 'Common Drone Fly', [1, 7, 8]);
const insects = taxon(1, 'Insecta', 'class', 50, 'Insects', []);
const RARE = [11, 12, 13].map((id) => taxon(id, `Vespula rara${id}`, 'species', 10, `Rare Yellowjacket ${id}`, [1, 2, 3]));
const TAXA = [insects, wasps, ground, german, common, hoverfly, ...RARE];

/** The drone fly's photo may not be kept. */
const toCompare = (t: RawTaxon) => ({
  id: 500 + t.id, url: `https://inaturalist-open-data.s3.amazonaws.com/photos/${500 + t.id}/square.jpg`,
  attribution: '(c) ann, some rights reserved', license_code: t === hoverfly ? null : 'cc-by',
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const named = (login: string, t: RawTaxon, n: number, body = '') => ({
  id: 900 + n, uuid: uuid(900 + n), current: true, disagreement: false, created_at: '2026-08-02T10:00:00Z', body, user: { login }, taxon: t,
  vision: false,
});

export const observation = (n: number, t: RawTaxon) => ({
  id: n, uuid: uuid(n), observed_on: '2026-08-01', place_guess: `Meadow ${n}`, obscured: false, description: '',
  // One record with a position is enough for species photos, and keeps a download to one lookup.
  location: n === 1 ? '45.5,-73.6' : null,
  quality_grade: 'needs_id', prefers_community_taxon: null, user: { login: `observer${n}`, prefers_community_taxa: true },
  taxon: t, community_taxon: null,
  photos: [{ id: n * 10, url: `https://inaturalist-open-data.s3.amazonaws.com/photos/${n * 10}/square.jpg`, attribution: `(c) observer${n}` }],
  identifications: [named(`observer${n}`, t, n)] as RawId[],
  comments: [] as { id?: number; uuid: string; created_at: string; body: string; user: { login: string } }[],
});

export class INaturalist {
  observations = [observation(1, german), observation(2, german), observation(3, ground), observation(4, common)];
  /** Bodies of the identifications received, and uuids marked reviewed. */
  identified: { observation_id: string; taxon_id: number; disagreement?: boolean; body?: string }[] = [];
  /** Species recorded near every record, seldom. */
  rare = RARE;
  reviewed: string[] = [];
  /** Bodies of the reports received. */
  reported: unknown[] = [];
  /** Answers every write with this status instead of accepting it. */
  refuse: number | null = null;
  /** Answers requests for an API token with this status. */
  refuseToken: number | null = null;
  /** Runs before an identification is accepted. */
  beforeAccept: () => Promise<unknown> = async () => {};

  async attach(context: BrowserContext) {
    await context.route('https://api.inaturalist.org/**', (route) => this.api(route));
    await context.route(/inaturalist-open-data|static\.inaturalist/, (route) => {
      const n = Number(/photos\/(\d+)/.exec(route.request().url())?.[1] ?? 0);
      return route.fulfill({
        contentType: 'image/svg+xml', headers: CORS,
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="hsl(${n * 7} 40% 45%)"/><circle cx="400" cy="300" r="120" fill="hsl(${n * 7} 70% 80%)"/></svg>`,
      });
    });
    await context.route('https://www.inaturalist.org/**', (route) => this.site(route));
  }

  private site(route: Route) {
    const url = new URL(route.request().url());
    if (url.pathname === '/oauth/authorize') {
      const back = new URL(url.searchParams.get('redirect_uri')!);
      if (back.href !== 'http://localhost:4174/namely-wild/oauth') return route.fulfill({ status: 400, body: 'Unknown redirect URI' });
      back.searchParams.set('code', 'a-code');
      back.searchParams.set('state', url.searchParams.get('state')!);
      // Playwright cannot fake a 302 in WebKit.
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
    }
    if (url.pathname === '/oauth/token') return json(route, { access_token: 'access', token_type: 'Bearer' });
    return this.refuseToken ? json(route, {}, this.refuseToken) : json(route, { api_token: 'jwt' });
  }

  private async api(route: Route) {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(request.url());
    const path = url.pathname.replace('/v2', '');
    if (request.method() === 'POST') {
      if (request.headers().authorization !== 'jwt') return json(route, { error: 'Unauthorized' }, 401);
      if (this.refuse) return json(route, { error: 'refused' }, this.refuse);
      const review = /^\/observations\/([\w-]+)\/review$/.exec(path)?.[1];
      if (review) {
        this.reviewed.push(review);
        return route.fulfill({ status: 204, headers: CORS });
      }
      if (path === '/flags') {
        this.reported.push(request.postDataJSON());
        return json(route, { id: 1 });
      }
      await this.beforeAccept();
      const sent = request.postDataJSON().identification;
      this.identified.push(sent);
      const mine = named('me', TAXA.find((t) => t.id === sent.taxon_id)!, 50 + this.identified.length, sent.body);
      mine.disagreement = sent.disagreement ?? false;
      const names = this.observations.find((o) => o.uuid === sent.observation_id)?.identifications;
      for (const i of names ?? []) if (i.user.login === 'me') i.current = false;
      names?.push(mine);
      return json(route, { results: [{ id: 1, uuid: mine.uuid, taxon: { id: sent.taxon_id } }] });
    }
    const ids = url.searchParams.get('id')?.split(',').map(Number);
    if (path === '/observations') return page(route, this.observations.filter((o) => !ids || ids.includes(o.id)));
    if (path === '/observations/species_counts') {
      const found = [german, common, hoverfly].map((t) => ({ count: 50, taxon: { ...t, default_photo: toCompare(t) } }));
      // Around a record there are enough species to choose from, and the app does not ask again for a wider circle.
      if (url.searchParams.has('lat')) found.push(...this.rare.map((t) => ({ count: 1, taxon: { ...t, default_photo: toCompare(t) } })));
      return page(route, found);
    }
    if (path === '/taxa') return page(route, TAXA.filter((t) => ids?.includes(t.id)));
    if (path === '/taxa/autocomplete') return page(route, [hoverfly]);
    if (path === '/users/me') return page(route, [{ id: 1, login: 'me' }]);
    return json(route, { error: `not faked: ${path}` }, 404);
  }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
export const json = (route: Route, body: unknown, status = 200) => route.fulfill({ json: body, status, headers: CORS });
const page = (route: Route, results: unknown[]) => json(route, { total_results: results.length, results });

export const test = base.extend<{ inat: INaturalist }>({
  inat: [async ({ context }, use) => {
    const inat = new INaturalist();
    await inat.attach(context);
    await use(inat);
  }, { auto: true }],
});

/** A download asks iNaturalist up to six times, a second apart, before it says how it ended. */
export const SETTLED_MS = 15_000;

/** Starts a feed of everything and goes back to Home, while the rest of it is still on its way. */
export async function startPack(p: Page) {
  await p.goto('./');
  // A phone without feeds opens on the first round, which has the same button.
  await p.getByRole('button', { name: 'I know a group' }).click();
  const begin = p.getByTestId('download');
  await expect(p.getByText('What do you know?').or(begin)).toBeVisible();
  // The second time the form opens on what was chosen the first time. Home stays mounted below it, with the same groups.
  if (!(await begin.isVisible())) await p.getByTestId('group-any').last().click();
  await begin.click();
  await expect(p).toHaveURL(/\/pack\//);
  await p.getByTestId('close-pack').click();
}

/** Waits on Home until the feed has its records and nothing more is on its way. */
export async function downloaded(p: Page, count = 4) {
  await expect(p.getByText(`${count} to name`, { exact: true }).first()).toBeVisible({ timeout: SETTLED_MS });
  await expect(p.getByRole('button', { name: 'Delete Anything' }).first()).toBeEnabled({ timeout: SETTLED_MS });
}

/** Leaves the app on Home, with one feed of four records complete on the phone. */
export async function downloadPack(p: Page) {
  await startPack(p);
  await downloaded(p);
  // The round stays mounted below the screens that came after it.
  await p.goto('./');
}

export async function openPack(p: Page) {
  await p.getByTestId('pack-Anything').click();
  await expect(p.getByText('1 of 4', { exact: true })).toBeVisible();
}

/** The first name of each of the four records, as someone would type it. */
const FIRST = ['germanica', 'germanica', 'vespula', 'vulgaris'];

/** Waits out the moment in which the app ignores a second tap. To agree is to give the name that the record has, unseen. */
export async function decide(p: Page, how: 'agree' | 'pass') {
  await p.waitForTimeout(500);
  if (how === 'pass') return p.getByTestId('pass').click();
  const choice = p.getByTestId(`choice-${german.id}`);
  if (await choice.isVisible()) return choice.click();
  const at = await p.getByText(/^\d of \d$/).textContent();
  await nameIt(p, FIRST[Number(at![0]) - 1]!);
}

export async function nameIt(p: Page, typed: string) {
  await p.getByTestId('name-it').click();
  await p.getByTestId('name-search').fill(typed);
  await p.getByTestId('result-0').click();
}

/** Names wait for a press of Send after this, unless `asIGo`, which is how the app comes. */
export async function signIn(p: Page, asIGo = false) {
  await p.goto('./settings');
  if (!asIGo) await p.getByRole('radio', { name: 'Only when I press send' }).click();
  const popup = p.waitForEvent('popup');
  await p.getByTestId('sign-in').click();
  await popup;
  await expect(p.getByText('Signed in as me')).toBeVisible();
}

/** Runs in the page. */
export const fillStorage = () => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function () { throw new DOMException('Full', 'QuotaExceededError'); };
  Object.assign(window, { makeRoom: () => { IDBObjectStore.prototype.put = put; } });
};

/** The database as the browser keeps it. Open a page without the app first, or the next write may come in between. */
export async function saved(page: Page) {
  const bytes = await page.evaluate(() => new Promise<number[]>((resolve) => {
    const opening = indexedDB.open('namely-wild', 1);
    opening.onsuccess = () => {
      const read = opening.result.transaction('files').objectStore('files').get('db');
      read.onsuccess = () => { opening.result.close(); resolve(Array.from(read.result as Uint8Array)); };
    };
  }));
  return new (await initSqlJs()).Database(Uint8Array.from(bytes));
}

export const save = (page: Page, db: Awaited<ReturnType<typeof saved>>) =>
  page.evaluate((b) => new Promise<void>((resolve) => {
    const opening = indexedDB.open('namely-wild', 1);
    opening.onsuccess = () => {
      const tx = opening.result.transaction('files', 'readwrite');
      tx.objectStore('files').put(Uint8Array.from(b), 'db');
      tx.oncomplete = () => { opening.result.close(); resolve(); };
    };
  }), Array.from(db.export()));

/** Breaks every record without a name, so that the pack screen cannot draw it. Leaves the app. */
export async function damage(page: Page) {
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec("UPDATE observation SET json = json_remove(json, '$.photos') WHERE uuid NOT IN (SELECT observation_uuid FROM decision)");
  await save(page, db);
}
