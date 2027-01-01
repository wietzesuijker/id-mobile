import { expect, type Locator } from '@playwright/test';
import { common, decide, downloaded, downloadPack, fillStorage, german, ground, hoverfly, named, nameIt, observation, openPack, save, saved, SETTLED_MS, signIn, startPack, test } from './inaturalist';

test('names a whole feed with no connection, then sends it', async ({ page, context, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await context.setOffline(true);

  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'drone');
  await page.getByTestId('keep').click();
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'germanica');
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible();
  await decide(page, 'pass');
  await expect(page.getByText('You looked at 4')).toBeVisible();
  await page.getByTestId('to-outbox').click();
  await expect(page.getByTestId('decision-pending')).toHaveCount(4);
  await expect(page.getByTestId('waiting')).toContainText('You are offline. Your 4 names stay on this phone.');
  expect(inat.identified).toEqual([]);

  await context.setOffline(false);
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('4 sent.');
  expect(inat.identified.map((i) => i.taxon_id).sort()).toEqual([german.id, hoverfly.id, german.id].sort());
  expect(inat.reviewed).toEqual([inat.observations[3]!.uuid]);
});

test('opens and shows photos with no connection after a reload', { tag: '@offline' }, async ({ page, context }) => {
  await downloadPack(page);
  await page.waitForFunction(async () => {
    const shell = await caches.open('shell');
    return navigator.serviceWorker.controller && (await shell.keys()).some((r) => r.url.includes('/_expo/static/'));
  });
  await context.setOffline(true);
  // The stand-in for the photo server would still answer.
  await context.route(/inaturalist-open-data|static\.inaturalist/, (route) => route.abort());
  await page.reload();
  await openPack(page);
  const choices = page.locator('[data-testid^=choice-]');
  await expect(choices).not.toHaveCount(0);
  const shown = (photos: Locator) => expect.poll(() =>
    photos.evaluateAll((all) => all.length > 0 && all.every((i) => (i as HTMLImageElement).naturalWidth === 800))).toBe(true);
  await shown(page.getByTestId('photo').locator('img'));
  await shown(choices.locator('img'));
});

test('an error answer is not kept as a photo', async ({ page, context }) => {
  let down = true;
  // Photos without an open licence may be shown but not read. Playwright allows all sites unless told otherwise.
  const headers = { 'Access-Control-Allow-Origin': 'https://www.inaturalist.org' };
  await context.route(/photos\/10\//, (route) => route.fulfill(down
    ? { status: 503, headers, contentType: 'text/html', body: 'busy' }
    : { headers, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>' }));
  await startPack(page);
  await expect(page.getByRole('button', { name: 'Finish the download' })).toBeVisible({ timeout: SETTLED_MS });
  await expect(page.getByText(/not all saved on this phone yet$/)).toBeVisible();

  down = false;
  await page.getByRole('button', { name: 'Finish the download' }).click();
  await downloaded(page);
});

test('a name that was sent can be changed and sent again', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 sent');
  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await page.getByLabel('Previous record').click();
  await expect(page.getByText('Sent to iNaturalist')).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 sent');
  expect(inat.identified.map((i) => i.taxon_id)).toEqual([4, 5]);
});

test('asks before sending a name the record has moved against', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();

  const [changed, gone] = inat.observations;
  changed!.identifications.push(named('expert', hoverfly, 50, 'Look at the eyes'));
  inat.observations = inat.observations.filter((o) => o !== gone);

  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('2 names held back for you to check.');
  expect(inat.identified).toEqual([]);

  await page.getByTestId('decision-held').filter({ hasText: 'Someone named it something else' }).click();
  await expect(page.getByTestId('held-reason')).toHaveText('Someone named it something else');
  await expect(page.getByText(hoverfly.preferred_common_name)).toBeVisible();
  await expect(page.getByText('Look at the eyes')).toBeVisible();
  await page.getByTestId('confirm').click();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
  expect(inat.identified).toEqual([{ observation_id: changed!.uuid, taxon_id: german.id }]);

  await page.getByTestId('decision-held').click();
  await expect(page.getByTestId('held-reason')).toHaveText('No longer on iNaturalist');
  await expect(page.getByTestId('confirm')).toBeHidden();
  await page.getByTestId('drop').click();
  await expect(page.getByTestId('decision-held')).toHaveCount(0);
});

for (const [answer, disagreement] of [['unsure', false], ['disagree', true]] as const)
  test(`a broader name is sent as ${answer}`, async ({ page, inat }) => {
    await signIn(page);
    await downloadPack(page);
    await openPack(page);
    await nameIt(page, 'vespula');
    await page.getByTestId(answer).click();
    await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
    await page.goto('./outbox');
    await page.getByTestId('send').click();
    await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
    expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: ground.id, disagreement }]);
  });

test('hides the existing name until you give yours', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await expect(page.getByTestId('names-hidden')).toBeVisible();
  await page.getByTestId('next').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await expect(page.getByTestId('names-hidden')).toBeVisible();
  await expect(page.getByText('Yellowjacket').filter({ visible: true })).toHaveCount(0);

  await nameIt(page, 'vulgaris');
  await expect(page.getByText('You see it differently')).toBeVisible();
  for (const t of [common, german])
    await expect(page.getByText(t.preferred_common_name, { exact: true }).filter({ visible: true })).toHaveCount(1);
  await page.getByTestId('keep').click();
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await expect(page.getByTestId('names-hidden')).toBeVisible();

  await page.goto('./manifest.json');
  expect((await saved(page)).exec('SELECT agreement FROM blind_pick')[0]?.values).toEqual([['different']]);
});

test('offers no way to take over the first name before a pick, in old feeds too', async ({ page }) => {
  await downloadPack(page);
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec('UPDATE pack SET blind = 0');
  await save(page, db);
  await page.goto('./');
  await openPack(page);
  await page.waitForTimeout(500);
  for (const at of ['1 of 4', '2 of 4']) {
    await expect(page.getByText(at, { exact: true })).toBeVisible();
    await expect(page.getByTestId('names-hidden')).toBeVisible();
    await expect(page.getByText(/agree/i)).toHaveCount(0);
    for (const key of ['a', 'Enter', ' ']) await page.keyboard.press(key);
    await expect(page.getByText(at, { exact: true })).toBeVisible();
    await page.keyboard.press('ArrowRight');
  }
  await page.goto('./outbox');
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('offers the species near a record by photo, and none when they are too few to hide the first name', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await expect(page.getByText(/^Seen within \d+ km$/)).toBeVisible();
  await expect(page.getByTestId(/^choice-/)).toHaveCount(5);
  await expect(page.getByTestId('name-it')).toHaveText('Another name');
  await page.waitForTimeout(500);
  await page.getByTestId(`choice-${german.id}`).click();
  await expect(page.getByText(`${german.preferred_common_name}. The first name says the same.`)).toBeVisible();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await expect(page.getByTestId('name-it')).toHaveText('Search any name');
  await expect(page.getByTestId(/^choice-/)).toHaveCount(0);
  await expect(page.getByText(/^Seen within/)).toHaveCount(0);
});

test('a choice that differs shows both names and where the first one came from, before anything is kept', async ({ page, inat }) => {
  inat.observations[0]!.identifications = [{ ...named('observer1', german, 1), vision: true }];
  await downloadPack(page);
  await openPack(page);
  await page.waitForTimeout(500);
  await page.keyboard.press('2');
  await expect(page.getByText('You see it differently')).toBeVisible();
  await expect(page.getByTestId('keep')).toHaveText(`Keep ${common.preferred_common_name}`);
  await expect(page.getByText("The photographer chose this from iNaturalist's image suggestion.")).toBeVisible();
  await page.goBack();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('records that come after the last answer wait for a tap', async ({ page, context, inat }) => {
  await downloadPack(page);
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec('UPDATE pack SET exhausted = 0');
  await save(page, db);
  let down = true;
  await context.route(/\/v2\/observations\?/, (route) => (down ? route.abort() : route.fallback()));
  await page.goto('./');
  await openPack(page);
  for (const at of ['2 of 4', '3 of 4', '4 of 4']) {
    await decide(page, 'pass');
    await expect(page.getByText(at, { exact: true })).toBeVisible();
  }
  await decide(page, 'pass');
  await expect(page.getByTestId('feed-end')).toBeVisible();
  inat.observations.push(observation(5, hoverfly));
  down = false;
  await page.getByTestId('more').click();
  await expect(page.getByText('1 more photo is here')).toBeVisible({ timeout: SETTLED_MS });
  await expect(page.getByTestId('feed-end')).toBeVisible();
  await page.getByTestId('continue').click();
  await expect(page.getByText('5 of 5', { exact: true })).toBeVisible();
  await expect(page.getByTestId('names-hidden')).toBeVisible();
});

test('a name given after the existing one was shown is not counted as given blind', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'pass');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous record').click();
  await nameIt(page, 'vulgaris');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./manifest.json');
  expect((await saved(page)).exec('SELECT agreement FROM blind_pick')).toEqual([]);
});

test('undo brings back the observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('keeps the queue and asks for a new sign-in when the old one has expired', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.refuse = 401;
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('sign in again');
  await expect(page.getByTestId('sign-in-to-send')).toHaveText('Sign in to send 1');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('searches all of iNaturalist for a name the pack lacks', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('zzz');
  await expect(page.getByText('No name on this phone matches.')).toBeVisible();
  await page.getByTestId('search-all').click();
  await expect(page.getByTestId('result-0')).toContainText(hoverfly.preferred_common_name);
  await expect(page.getByText(common.name)).toHaveCount(0);
});

test('a double tap decides one observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.waitForTimeout(500);
  await page.getByTestId(`choice-${german.id}`).dblclick();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('undo brings back an earlier name and its comment', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('add-comment').click();
  await page.getByTestId('comment').fill('Dots on the face');
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await page.getByTestId('keep').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous record').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('decision-pending').click();
  await expect(page.getByText(`You said ${common.preferred_common_name}`)).toBeVisible();
  await expect(page.getByText('Dots on the face')).toBeVisible();
});

test('looking at the photos keeps what was typed', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('vulg');
  await page.getByTestId('look').click();
  await expect(page).toHaveURL(/photos/);
  await page.goBack();
  await expect(page.getByTestId('name-search')).toHaveValue('vulg');
});

test('compares a species with the photo while offline, then names it', async ({ page, context, inat }) => {
  await downloadPack(page);
  await context.setOffline(true);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('common');
  await expect(page.getByTestId('result-1')).toBeVisible();
  await expect(page.getByTestId(/^compare-/)).toHaveCount(1);
  await page.getByRole('button', { name: 'Compare with Common Yellowjacket' }).click();
  for (const file of ['10/large', '505/medium'])
    await expect.poll(() => page.locator(`img[src*="/${file}."]:visible`).evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([800]);
  await expect(page.getByText('© ann, some rights reserved')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('name-search')).toHaveValue('common');
  await page.getByRole('button', { name: 'Compare with Common Yellowjacket' }).click();
  await page.getByTestId('take').click();
  await page.getByTestId('keep').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  expect(inat.identified).toEqual([]);
});

test('does not download everything when a typed group was never chosen', async ({ page }) => {
  await page.goto('./new');
  await page.getByLabel('Search for a family, a genus or a species', { exact: true }).fill('tenax');
  await page.keyboard.press('Enter');
  await expect(page.getByText(hoverfly.preferred_common_name)).toBeVisible();
  await expect(page.getByTestId('download')).toHaveCount(0);
  await page.getByText(hoverfly.preferred_common_name).click();
  await page.getByTestId('download').click();
  await page.getByTestId('close-pack').click();
  await expect(page.getByTestId(`pack-${hoverfly.preferred_common_name}`)).toBeVisible();
});

test('a comment left unfinished is not sent with a later answer', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await nameIt(page, 'vespula');
  await page.getByTestId('unsure').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous record').click();
  await page.getByTestId('name-it').click();
  await page.getByTestId('add-comment').click();
  await page.getByTestId('comment').fill('unfinished thought');
  await page.goBack();

  inat.observations[0]!.taxon = common;
  await page.goBack();
  await page.getByTestId('outbox').click();
  await page.getByTestId('send').click();
  await page.getByTestId('decision-held').click();
  await page.getByTestId('confirm').click();
  await page.getByTestId('unsure').click();
  await expect(page.getByTestId('change')).toBeVisible();
  await expect(page.getByText('unfinished thought')).toBeHidden();
  await page.goBack();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
  expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: ground.id, disagreement: false }]);
});

test('a change made while the name is on its way is refused out loud, and the pack stays put', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  let accept = () => {};
  inat.beforeAccept = () => new Promise<void>((resolve) => (accept = resolve));
  await page.goBack();
  await page.getByTestId('outbox').click();
  const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/identifications'));
  await page.getByTestId('send').click();
  await posted;
  await page.goBack();
  await page.getByTestId('pack-Anything').click();
  await page.getByLabel('Previous record').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByTestId('refused')).toContainText('already on its way');
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  accept();
  await expect(page.getByText('Sent to iNaturalist')).toBeVisible();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  expect(inat.identified.map((i) => i.taxon_id)).toEqual([german.id]);
});

test('a busy server does not sign anyone out', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.refuseToken = 429;
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('iNaturalist is busy');
  await expect(page.getByTestId('send')).toHaveText('Send 1 as me');
});

test('a second tab is refused instead of overwriting the first', async ({ page, context }) => {
  await downloadPack(page);
  const second = await context.newPage();
  await second.goto('./');
  await expect(second.getByText('Namely Wild is open in another tab.')).toBeVisible();
  await page.close();
  await second.reload();
  await expect(second.getByTestId('pack-Anything')).toBeVisible();
});

test('a feed that could not be saved says so', async ({ page }) => {
  await page.goto('./new');
  await page.getByTestId('group-any').click();
  await expect(page.getByTestId('download')).toBeEnabled();
  await page.evaluate(fillStorage);
  await page.getByTestId('download').click();
  await expect(page.getByText('That could not be saved.')).toBeVisible();
});

test('a name that could not be saved is not kept or sent', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.evaluate(fillStorage);
  await decide(page, 'agree');
  await expect(page.getByTestId('refused')).toContainText('could not be saved');
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByTestId('unsaved')).toContainText('could not be saved');
  await page.goBack();
  await page.evaluate(() => (window as unknown as { makeRoom(): void }).makeRoom());
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'pass');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('a name caught mid-send by a reload may have arrived, and says so before it is taken back', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.beforeAccept = () => new Promise(() => {});
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('decision-sending')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('decision-pending')).toContainText('May already be sent');
  await page.getByTestId('decision-pending').click();
  await expect(page.getByTestId('maybe-sent')).toContainText('does not remove it there');
  await page.getByTestId('drop').click();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('the app opens with a full storage and a name caught mid-send', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.beforeAccept = () => new Promise(() => {});
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('decision-sending')).toBeVisible();
  await page.addInitScript(fillStorage);
  await page.goto('./');
  await expect(page.getByTestId('pack-Anything')).toBeVisible();
});

test('a name that was posted but could not be saved is not shown as on its way', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  inat.beforeAccept = () => page.evaluate(fillStorage);
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('could not save its progress');
  await expect(page.getByTestId('decision-sending')).toContainText('May already be sent');
  await page.getByTestId('decision-sending').click();
  await expect(page.getByTestId('maybe-sent')).toBeVisible();
  await expect(page.getByText('On its way to iNaturalist.')).toHaveCount(0);
});

test('a held name can only be settled where the change is shown', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.observations[0]!.identifications.push(named('expert', hoverfly, 50));
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 name held back');

  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous record').click();
  await expect(page.getByTestId('to-review')).toBeVisible();
  for (const id of [`choice-${german.id}`, 'pass', 'name-it']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.waitForTimeout(500);
  for (const key of ['1', 'r', 'i']) await page.keyboard.press(key);
  await page.getByTestId('to-review').click();
  await expect(page.getByTestId('held-reason')).toBeVisible();
  await expect(page.getByText('expert', { exact: false }).last()).toBeVisible();
});

test('holding a key down decides one observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.waitForTimeout(500);
  await page.keyboard.down('r');
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(500);
    await page.keyboard.down('r');
  }
  await page.keyboard.up('r');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
});

test('a name chosen while a send brings in a rival name is held, not sent over it', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  inat.observations[1]!.identifications.push(named('expert', hoverfly, 50));
  let accept = () => {};
  inat.beforeAccept = () => new Promise<void>((resolve) => (accept = resolve));
  await page.goto('./outbox');
  const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/identifications'));
  await page.getByTestId('send').click();
  await posted;

  await page.getByTestId('decision-pending').click();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('name-search')).toBeVisible();
  accept();
  await (await posted).response();
  await page.waitForTimeout(500);
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page.getByText(`You said ${common.preferred_common_name}`)).toBeVisible();
  await page.goBack();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText(/^1 name held back/);
  expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: german.id }]);
});
