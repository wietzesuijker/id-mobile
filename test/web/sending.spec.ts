import { expect } from '@playwright/test';
import { common, decide, downloadPack, fillStorage, german, ground, hoverfly, named, nameIt, openPack, signIn, test } from './inaturalist';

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
