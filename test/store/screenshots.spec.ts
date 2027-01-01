import { expect, test, type Page } from '@playwright/test';

/**
 * Makes the screenshots for the README and the stores. Records come from iNaturalist, and every photo is CC0.
 * Usernames and the rival name in the held decision are made up. Nothing is ever posted.
 */
const MOTH = 422577840;
const ANT = 422483811;
const PACK = [MOTH, ANT, 422513126, 422813398, 422823202, 422418868, 422623079, 422361485];
const LOGINS = ['first_identifier', 'second_identifier', 'third_identifier'];
const OUT = 'fastlane/metadata/android/en-US/images/phoneScreenshots';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 88 });
};

test.beforeEach(async ({ context }) => {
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
    if (request.method() !== 'GET') return route.fulfill({ status: 200, headers: CORS, json: { results: [{ id: 1 }] } });
    const url = new URL(request.url());
    if (url.pathname.endsWith('/users/me'))
      return route.fulfill({ headers: CORS, json: { total_results: 1, results: [{ id: 1, login: 'your_name' }] } });
    const checking = url.searchParams.has('id');
    if (url.pathname.endsWith('/observations') && !checking)
      for (const [k, v] of Object.entries({ id: PACK.join(','), quality_grade: 'casual,needs_id,research', photo_license: 'cc0' })) url.searchParams.set(k, v);
    const answer = await route.fetch({ url: url.href, headers: { Accept: 'application/json' } });
    if (!/\/(observations|species_counts)$/.test(url.pathname)) return route.fulfill({ response: answer, headers: CORS });
    const body = await answer.json();
    if (url.pathname.endsWith('/species_counts')) {
      for (const { taxon } of body.results) if (taxon.default_photo?.license_code !== 'cc0') taxon.default_photo = null;
      return route.fulfill({ headers: CORS, json: body });
    }
    body.results.sort((a: { id: number }, b: { id: number }) => PACK.indexOf(a.id) - PACK.indexOf(b.id));
    for (const o of body.results)
      o.identifications.forEach((i: { user: { login: string } }, at: number) => (i.user.login = LOGINS[at % LOGINS.length]!));
    const ant = body.results.find((o: { id: number }) => o.id === ANT);
    if (checking && ant)
      ant.identifications.push({
        uuid: 'made-up', current: true, disagreement: false, created_at: new Date().toISOString(), body: '',
        user: { login: 'another_identifier' },
        taxon: { id: 2, name: 'Pheidole megacephala', rank: 'species', rank_level: 10, preferred_common_name: 'Big-headed Ant', ancestor_ids: [1, 2] },
      });
    return route.fulfill({ headers: CORS, json: body });
  });
});

const download = async (page: Page) => {
  await page.goto('./');
  await page.getByTestId('new-pack').click();
  await page.getByText('Insects', { exact: true }).click();
  await page.getByTestId('download').click();
  await expect(page.getByText('Ready offline')).toBeVisible({ timeout: 90_000 });
};

test('light', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./settings');
  const popup = page.waitForEvent('popup');
  await page.getByTestId('sign-in').click();
  await popup;
  await expect(page.getByText('Signed in as your_name')).toBeVisible();
  await download(page);
  await page.getByTestId('pack-Insects').click();
  await shot(page, '1-pack');
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('orange');
  await shot(page, '2-search');
  await page.getByTestId('name-search').fill('paranotoreas');
  await page.getByTestId(/^result-/).filter({ hasText: 'genus' }).click();
  await shot(page, '3-question');
  await page.getByTestId('unsure').click();
  for (const at of [2, 3, 4]) {
    await expect(page.getByText(`${at} of ${PACK.length}`, { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await page.getByTestId('agree').click();
  }
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await page.getByTestId('decision-held').click();
  await expect(page.getByTestId('held-reason')).toBeVisible();
  await shot(page, '4-held');
  await page.goto('./');
  await shot(page, '5-home');
});

test.describe('dark', () => {
  test.use({ colorScheme: 'dark' });
  test('dark', async ({ page }) => {
    test.setTimeout(120_000);
    await download(page);
    await page.getByTestId('pack-Insects').click();
    await page.getByTestId('next').click();
    await shot(page, '6-dark');
  });
});
