import { expect } from '@playwright/test';
import { common, decide, downloaded, downloadPack, german, hoverfly, named, nameIt, observation, openPack, save, saved, signIn, startPack, test } from './inaturalist';

/** A name that goes too early arrives within three seconds. */
const NOTHING_SENT_MS = 5_000;
const sent = (inat: { identified: { observation_id: string }[] }) => inat.identified.map((i) => Number(i.observation_id.slice(-2)));

test('a name goes once the next one is given, and one taken back before that never does', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  expect(inat.identified).toEqual([]);

  await decide(page, 'agree');
  await expect.poll(() => sent(inat)).toEqual([1]);
  await expect(page.getByTestId('so-far')).toContainText('1 sent');
  await expect(page.getByTestId('so-far').locator('div').last()).toHaveCSS('-webkit-user-select', 'none');
  await page.getByTestId('close-pack').click();
  await expect.poll(() => sent(inat)).toEqual([1, 2]);
  await expect(page.getByTestId('outbox')).toHaveText('See what happened');
  await expect(page.getByText('me', { exact: true })).toBeVisible();
});

test('looking at a photo is not leaving, so the last name can still be undone', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /open it large$/ }).click();
  await expect(page).toHaveURL(/\/photos\//);
  await page.waitForTimeout(NOTHING_SENT_MS);
  expect(inat.identified).toEqual([]);
  await page.goBack();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('close-pack').click();
  await expect(page.getByTestId('start')).toBeVisible();
  expect(inat.identified).toEqual([]);
});

test('nothing on Home moves under a finger when a name goes', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  let letGo = () => {};
  const held = new Promise<void>((resolve) => { letGo = resolve; });
  await page.route('**/users/api_token', async (route) => { await held; await route.fallback(); });
  let answer = () => {};
  const unanswered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/v2/identifications', async (route) => { await unanswered; await route.fallback(); });
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('close-pack').click();
  await expect(page.getByTestId('outbox')).toHaveText('1 name on the way');
  await page.waitForTimeout(1_000);
  const group = page.getByTestId('pack-Anything');
  const before = await group.boundingBox();
  const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/v2/identifications'));
  letGo();
  await posted;
  await page.waitForTimeout(1_000);
  await expect(page.getByTestId('outbox')).toHaveText('1 name on the way');
  expect(await group.boundingBox()).toEqual(before);
  answer();
  await expect.poll(() => sent(inat)).toEqual([1]);
  await expect(page.getByTestId('outbox')).toHaveText('See what happened');
  expect(await group.boundingBox()).toEqual(before);
});

test('a held name changed from the records waits for its Undo like any other', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  inat.observations[0]!.identifications.push(named('expert', hoverfly, 50));
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  for (const at of ['2 of 4', '1 of 4']) {
    await page.getByLabel('Previous record').click();
    await expect(page.getByText(at, { exact: true })).toBeVisible();
  }
  await page.getByTestId('to-review').click();
  await page.getByTestId('change').click();
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page).toHaveURL(/\/review\//);
  await page.waitForTimeout(NOTHING_SENT_MS);
  expect(sent(inat)).not.toContain(1);
  await page.goBack();
  await expect(page.getByTestId('undo')).toBeVisible();
  await page.getByTestId('close-pack').click();
  await expect.poll(() => sent(inat)).toContain(1);
});

test('a name given in one list cannot be undone from another, because it does not wait for that', async ({ page, inat, context }) => {
  await signIn(page, true);
  await downloadPack(page);
  await downloadPack(page);
  await page.getByTestId('pack-Anything').first().click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await decide(page, 'agree');
  await expect(page.getByTestId('undo')).toBeVisible();
  await page.getByTestId('close-pack').click();
  await page.getByTestId('pack-Anything').last().click();
  await expect(page.getByTestId('pass')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('undo')).toBeHidden();
  await context.setOffline(false);
  await expect.poll(() => sent(inat)).toEqual([1]);
});

test('a name changed from Your names does not move the list underneath', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  inat.observations[0]!.identifications.push(named('expert', hoverfly, 50));
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('next').click();
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('so-far').click();
  await page.getByTestId('decision-held').click();
  await page.getByTestId('change').click();
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page).toHaveURL(/\/review\//);
  await page.goBack();
  await expect(page).toHaveURL(/\/outbox/);
  await page.goBack();
  await expect(page).toHaveURL(/\/pack\//);
  await page.waitForTimeout(500);
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible();
});

test('nobody else can sign in while a name is on its way', async ({ page, inat }) => {
  let land = () => {};
  const landed = new Promise<void>((done) => { land = done; });
  await page.route('**/v2/identifications', async (route) => { await landed; await route.fallback(); });
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  const post = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/v2/identifications'));
  await page.getByTestId('close-pack').click();
  await post;
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('sign-in')).toBeDisabled();
  land();
  await expect(page.getByTestId('sign-in')).toBeEnabled();
  expect(sent(inat)).toEqual([1]);
});

test('Home offers the sign-in until someone is signed in', async ({ page }) => {
  await downloadPack(page);
  await page.goto('./');
  await page.getByTestId('account').click();
  await expect(page.getByTestId('sign-in')).toBeVisible();
});

test('names given without a connection go by themselves when it is back', async ({ page, context, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await openPack(page);
  await context.setOffline(true);
  for (const next of ['2 of 4', '3 of 4', '4 of 4']) {
    await decide(page, 'agree');
    await expect(page.getByText(next, { exact: true })).toBeVisible();
  }
  await decide(page, 'agree');
  await page.getByTestId('close-pack').click();
  await expect(page.getByText('4 names go to iNaturalist by themselves when you are back online')).toBeVisible();
  await page.getByTestId('outbox').click();
  await expect(page.getByTestId('going')).toBeVisible();
  await expect(page.getByTestId('send')).toHaveCount(0);
  expect(inat.identified).toEqual([]);

  inat.observations[2]!.identifications.push(named('expert', hoverfly, 51));
  await context.setOffline(false);
  await expect.poll(() => sent(inat).sort()).toEqual([1, 2, 4]);
  await expect(page.getByTestId('decision-held')).toHaveCount(1);
});

test('names from before signing in wait for a press', async ({ page, inat }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./settings');
  await expect(page.getByText(/^Once you sign in, each new name is sent as you go/)).toBeVisible();
  await signIn(page, true);
  await page.goto('./outbox');
  await expect(page.getByTestId('send')).toHaveText('Send 1 as me');
  expect(inat.identified).toEqual([]);
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
});

test('a feed opened later drops what others finished, and shows what they said', async ({ page, inat }) => {
  await downloadPack(page);
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec('UPDATE pack SET created_at = created_at - 3600000, read_at = NULL');
  await save(page, db);
  inat.observations[1]!.quality_grade = 'research';
  inat.observations[2]!.comments.push({ uuid: 'c', created_at: '2026-08-03T10:00:00Z', body: 'Photo 2 shows the face', user: { login: 'bo' } });
  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await expect(page.getByText('1 of 3', { exact: true })).toBeVisible();
  await page.goto('./manifest.json');
  const later = (await saved(page)).exec("SELECT json ->> '$.comments[0].body' FROM observation WHERE id = 3");
  expect(later[0]!.values).toEqual([['Photo 2 shows the face']]);
});

test('someone who saves data gets the photos of the next five records, and more as they go', async ({ page, inat }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  inat.observations = Array.from({ length: 12 }, (_, i) => observation(i + 1, i % 2 ? german : common));
  const fetched = new Set<number>();
  page.on('request', (r) => {
    const n = Number(/photos\/(\d+)\/large/.exec(r.url())?.[1]);
    if (n) fetched.add(n / 10);
  });
  await startPack(page);
  await downloaded(page, 12);
  expect([...fetched].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  await page.getByTestId('pack-Anything').click();
  await decide(page, 'pass');
  await expect.poll(() => fetched.has(6)).toBe(true);
  expect(fetched.size).toBe(6);

  await page.goto('./settings');
  await page.getByRole('radio', { name: 'Everything' }).click();
  await expect.poll(() => fetched.size).toBe(12);
});

test('a species with no confirmed record near the photo comes back once, and goes when they keep it', async ({ page, inat }) => {
  await signIn(page, true);
  await downloadPack(page);
  await page.route(/\/v2\/observations\?.*radius=200/, (route) => route.fulfill({
    json: { total_results: 0, results: [] }, headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await openPack(page);
  await nameIt(page, 'rara11');
  await page.getByTestId('keep').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('close-pack').click();
  await expect(page.getByTestId('outbox')).toHaveText('Look again');
  expect(inat.identified).toEqual([]);
  await page.getByTestId('outbox').click();
  await page.getByTestId('decision-held').click();
  await expect(page.getByTestId('held-reason')).toHaveText('No confirmed record near here');
  await page.getByTestId('confirm').click();
  await expect.poll(() => sent(inat)).toEqual([1]);
});

test('a photo opens large where you were looking, and turns from there', async ({ page, inat }) => {
  const [first] = inat.observations;
  first!.photos = [1, 2, 3].map((n) => ({ ...first!.photos[0]!, id: 500 + n, attribution: `(c) photographer${n}` }));
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('next-photo').click();
  await page.getByRole('button', { name: 'Photo 2 of 3 of the record, open it large' }).click();
  await expect(page).toHaveURL(/\/photos\//);
  const strip = page.getByTestId('photos');
  await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
  await expect(strip.getByAltText('Photo 2 of 3, organism to name')).toBeInViewport({ ratio: 0.9 });
  await page.getByRole('button', { name: 'Next photo' }).last().click();
  await expect(strip.getByAltText('Photo 3 of 3, organism to name')).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByText('3 of 3', { exact: true })).toBeVisible();
  const portrait = page.viewportSize()!;
  await page.setViewportSize({ width: portrait.height, height: portrait.width });
  await expect(strip.getByAltText('Photo 3 of 3, organism to name')).toBeInViewport({ ratio: 0.9 });
  await page.waitForTimeout(500);
  await expect(page.getByText('3 of 3', { exact: true })).toBeVisible();
  await page.setViewportSize(portrait);
  await page.goBack();
  await expect(page.getByText('Photo 2 of 3', { exact: true })).toBeVisible();
});
