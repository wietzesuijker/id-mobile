import { expect, test, type Page } from '@playwright/test';

/**
 * Makes the screenshots for the README and the stores. Records come from iNaturalist, and every photo is CC0.
 * Usernames, and what other people answer after a name is sent, are made up. Nothing is ever posted.
 */
const LONGWING = 423040594;
const OSPREY = 423030416;
const FEED = [LONGWING, 423039254, 423030442, OSPREY, 423031946, 423030445, 422573998, 422809379];
const LOGINS = ['first_identifier', 'second_identifier', 'third_identifier'];
const OUT = 'fastlane/metadata/android/en-US/images/phoneScreenshots';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

type Taxon = { id: number; name: string; default_photo?: { license_code: string | null; url?: string } | null };
type Identification = { uuid: string; current: boolean; user: { login: string }; taxon: Taxon };
type Observation = {
  id: number; uuid: string; quality_grade: string; taxon: Taxon; photos: { license_code: string | null }[]; identifications: Identification[];
};

/** What each record of the feed was named before. */
const named = new Map<number, Taxon>();

test.beforeEach(async ({ context }) => {
  const mine = new Map<string, Identification>();
  /** iNaturalist is often busy for a moment. */
  const ask = async (path: string, tries = 4): Promise<{ results: unknown[] }> => {
    const answer = await context.request.get(`https://api.inaturalist.org/v2/${path}`);
    if (answer.ok()) return answer.json();
    if (tries === 1) throw new Error(`iNaturalist answers ${answer.status()}`);
    await new Promise((done) => setTimeout(done, 5_000));
    return ask(path, tries - 1);
  };
  const photos = new Map<number, Taxon['default_photo']>();
  /** A CC0 photo for every species whose own photo has another licence. Without one, the species has no photo. */
  const photograph = async (taxa: Taxon[]) => {
    const bare = taxa.filter((t) => t.default_photo?.license_code !== 'cc0');
    const unknown = bare.filter((t) => !photos.has(t.id));
    const { results } = unknown.length === 0 ? { results: [] } : await ask(`observations?taxon_id=${unknown.map((t) => t.id).join(',')}&photo_license=cc0&quality_grade=research`
      + '&order_by=votes&per_page=200&fields=(photos:(id:!t,url:!t,license_code:!t,attribution:!t),taxon:(id:!t,ancestor_ids:!t))') as
      { results: { photos: NonNullable<Taxon['default_photo']>[]; taxon: { id: number; ancestor_ids: number[] } }[] };
    for (const t of unknown)
      photos.set(t.id, results.find((o) => o.taxon.ancestor_ids.includes(t.id) && o.photos[0]?.license_code === 'cc0')?.photos[0] ?? null);
    for (const t of bare) t.default_photo = photos.get(t.id) ?? null;
  };

  await context.route('https://www.inaturalist.org/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/oauth/authorize')
      return route.fulfill({ headers: CORS, json: { access_token: 'none', api_token: 'none' } });
    const back = new URL(url.searchParams.get('redirect_uri')!);
    back.search = new URLSearchParams({ code: 'none', state: url.searchParams.get('state')! }).toString();
    return route.fulfill({ status: 302, headers: { Location: back.href } });
  });
  await context.route('https://api.inaturalist.org/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (request.method() !== 'GET') {
      const sent = request.postDataJSON()?.identification;
      if (!sent) return route.fulfill({ status: 204, headers: CORS });
      const taxon = (await ask(`taxa/${sent.taxon_id}?fields=(id:!t,name:!t,rank:!t,rank_level:!t,preferred_common_name:!t,ancestor_ids:!t)`)).results[0] as Taxon;
      const id = { id: 1, uuid: `mine-${sent.observation_id}`, current: true, created_at: new Date().toISOString(), body: '', user: { login: 'your_name' }, taxon };
      mine.set(sent.observation_id, id);
      return route.fulfill({ headers: CORS, json: { total_results: 1, results: [id] } });
    }
    const url = new URL(request.url());
    if (url.pathname.endsWith('/users/me'))
      return route.fulfill({ headers: CORS, json: { total_results: 1, results: [{ id: 1, login: 'your_name' }] } });
    if (url.pathname.endsWith('/observations') && !url.searchParams.has('id'))
      url.search = new URLSearchParams({
        id: FEED.join(','), quality_grade: 'casual,needs_id,research', per_page: '30', fields: url.searchParams.get('fields')!,
      }).toString();
    const answer = await route.fetch({ url: url.href, headers: { Accept: 'application/json' } });
    // When iNaturalist is busy, the app is told so, and asks again.
    if (!answer.ok() || !/\/(observations|species_counts)$/.test(url.pathname)) return route.fulfill({ response: answer, headers: CORS });
    const body = await answer.json();
    if (url.pathname.endsWith('/species_counts')) {
      await photograph((body.results as { taxon: Taxon }[]).map((r) => r.taxon));
      return route.fulfill({ headers: CORS, json: body });
    }
    const records = body.results as Observation[];
    records.sort((a, b) => FEED.indexOf(a.id) - FEED.indexOf(b.id));
    for (const o of records) {
      if (o.photos?.some((p) => p.license_code !== undefined && p.license_code !== 'cc0')) throw new Error(`Record ${o.id} is not CC0`);
      if (o.taxon) named.set(o.id, o.taxon);
      o.identifications?.forEach((i, at) => (i.user.login = LOGINS[at % LOGINS.length]!));
      const own = mine.get(o.uuid);
      if (!own) continue;
      o.identifications.push(own);
      if (own.taxon.id === o.taxon.id) o.quality_grade = 'research';
    }
    return route.fulfill({ headers: CORS, json: body });
  });
});

test.afterEach(({ context }) => context.unrouteAll({ behavior: 'ignoreErrors' }));

/** Names the record on screen as it was named before, from the choices when it is among them. */
const agree = async (page: Page, n: number) => {
  await expect(page.getByText(`${n} of ${FEED.length}`, { exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  const choice = page.getByTestId(`choice-${named.get(FEED[n - 1]!)!.id}`);
  if (await choice.isVisible()) return choice.click();
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill(named.get(FEED[n - 1]!)!.name);
  await page.getByTestId('result-0').click();
};

test('pictures', async ({ page }) => {
  test.setTimeout(240_000);
  const shoot = async (name: string) => {
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 88 });
  };
  await page.goto('./');
  await expect(page.getByTestId('show-me')).toBeVisible();
  await shoot('1-question');
  await page.getByTestId('show-me').click();
  await shoot('2-answer');
  await page.goto('./settings');
  const popup = page.waitForEvent('popup');
  await page.getByTestId('sign-in').click();
  await popup;
  await expect(page.getByText('Signed in as your_name')).toBeVisible();
  await page.goto('./new?group=any');
  await page.getByTestId('download').click();
  await expect(page.getByTestId('close-pack')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`1 of ${FEED.length}`, { exact: true })).toBeVisible();
  await page.waitForTimeout(15_000);
  await shoot('3-waiting');
  await page.locator(`[data-testid^="choice-"]:not([data-testid="choice-${named.get(LONGWING)!.id}"])`).first().click();
  await expect(page.getByTestId('another')).toBeVisible();
  await shoot('4-two-names');
  await page.getByTestId('another').click();
  await page.getByTestId('name-search').fill(named.get(LONGWING)!.name);
  await page.getByTestId('result-0').click();
  for (const n of [2, 3, 4]) await agree(page, n);
  // Reloading the page would cut off a name that is on its way.
  await expect(page.getByTestId('so-far')).toContainText('3 sent', { timeout: 60_000 });
  await page.getByTestId('close-pack').click();
  await page.getByTestId('outbox').click();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();
  await expect(page.getByText('On the way')).toHaveCount(0, { timeout: 60_000 });
  await shoot('6-your-names');
  await page.goBack();
  await expect(page.getByText(/research grade after your name/)).toBeVisible({ timeout: 30_000 });
  await shoot('5-home');
});
