import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { decide, downloadPack, type INaturalist, openPack, save, saved, signIn, test } from './inaturalist';

const RUDE = { id: 77, uuid: 'c', created_at: '2026-08-03T10:00:00Z', body: 'You are all fools', user: { login: 'bo' } };

/** Opens the sheet from the first record, which shows what others said once it has an answer. */
async function openSheet(page: Page, how: 'agree' | 'pass' = 'pass') {
  await page.goto('./');
  await openPack(page);
  await decide(page, how);
  await page.getByTestId('previous').click();
  await page.getByTestId('to-report').click();
  await expect(page.getByText('Hide someone', { exact: true })).toBeVisible();
}

async function withComment(page: Page, inat: INaturalist) {
  inat.observations[0]!.comments.push(RUDE);
  await downloadPack(page);
}

test('a comment is reported to iNaturalist, under the login of whoever is signed in', async ({ page, inat }) => {
  await withComment(page, inat);
  await signIn(page);
  await openSheet(page);
  const send = page.getByRole('button', { name: 'Send the report' });
  await expect(send).toBeDisabled();
  await page.getByRole('radio', { name: "bo's comment" }).click();
  await expect(page.getByText('You are all fools').last()).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Made by AI' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Breaks copyright' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Offensive or misleading' }).click();
  await send.click();
  await expect(page.getByText('Your report is sent.')).toBeVisible();
  expect(inat.reported).toEqual([{ flag: { flaggable_type: 'Comment', flaggable_id: 77, flag: 'inappropriate' } }]);
  await expect(send).toBeDisabled();
});

test('a long login is readable on the button that hides it', async ({ page, inat }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const login = 'someone_with_the_longest_login_there_is_';
  inat.observations[0]!.comments.push({ ...RUDE, user: { login } });
  await downloadPack(page);
  await openSheet(page);
  const button = page.getByRole('button', { name: `Hide everything by ${login}` });
  const [box, text] = [await button.boundingBox(), await button.getByText(login).boundingBox()];
  expect(text!.x).toBeGreaterThanOrEqual(box!.x);
  expect(text!.x + text!.width).toBeLessThanOrEqual(box!.x + box!.width);
});

test('an account can be reported', async ({ page, inat }) => {
  const [first] = inat.observations;
  for (const by of [first!.user, first!.identifications[0]!.user]) Object.assign(by, { id: 501 });
  await downloadPack(page);
  await signIn(page);
  await openSheet(page);
  await page.getByRole('radio', { name: "observer1's account" }).click();
  await page.getByRole('radio', { name: 'Spam' }).click();
  await page.getByRole('button', { name: 'Send the report' }).click();
  await expect(page.getByText('Your report is sent.')).toBeVisible();
  expect(inat.reported).toEqual([{ flag: { flaggable_type: 'User', flaggable_id: 501, flag: 'spam' } }]);
});

test('a refused report says so and keeps what was typed', async ({ page, context, inat }) => {
  await downloadPack(page);
  await signIn(page);
  await openSheet(page);
  await page.getByRole('radio', { name: 'Photo by observer1' }).click();
  await page.getByRole('radio', { name: 'Something else' }).click();
  const field = page.getByTestId('reason');
  const send = page.getByRole('button', { name: 'Send the report' });
  await field.fill('no');
  await expect(send).toBeDisabled();
  await field.fill('Shows a house number');
  await context.setOffline(true);
  await expect(page.getByText('Reports need a connection.')).toBeVisible();
  await expect(send).toHaveCount(0);
  await context.setOffline(false);
  inat.refuse = 422;
  await send.click();
  await expect(page.getByText('iNaturalist did not accept this report.')).toBeVisible();
  await expect(field).toHaveValue('Shows a house number');
  inat.refuse = null;
  await send.click();
  await expect(page.getByText('Your report is sent.')).toBeVisible();
  expect(inat.reported).toEqual([{ flag: { flaggable_type: 'Photo', flaggable_id: 10, flag: 'Shows a house number' } }]);
});

test('without a sign-in the sheet opens the record on iNaturalist, where it can be reported', async ({ page, context }) => {
  await context.route('https://www.inaturalist.org/**', (route) => route.fulfill({ body: 'The record' }));
  await downloadPack(page);
  await openSheet(page);
  await expect(page.getByRole('button', { name: 'Send the report' })).toHaveCount(0);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open the record on iNaturalist' }).click()]);
  await expect(tab).toHaveURL('https://www.inaturalist.org/observations/1');
});

test('hiding someone takes their photos and words out of sight until they are shown again', async ({ page, context, inat }) => {
  inat.observations[0]!.comments.push(RUDE);
  const [, second] = inat.observations;
  second!.user.login = 'bo';
  await downloadPack(page);
  await openSheet(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Hide everything by bo' }).click();
  await expect(page.getByText('You hid bo.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide everything by bo' })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText('1 of 3', { exact: true })).toBeVisible();
  await expect(page.getByText('You are all fools')).toHaveCount(0);
  await context.setOffline(false);

  await page.goto('./settings');
  await page.getByRole('button', { name: 'Show bo again' }).click();
  await expect(page.getByText('You see bo again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show bo again' })).toHaveCount(0);
  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('previous').click();
  await expect(page.getByText('You are all fools')).toBeVisible();
});

test('a name given on the record of someone hidden stays, and theirs is no longer by their login', async ({ page }) => {
  await downloadPack(page);
  await openSheet(page, 'agree');
  await page.getByRole('button', { name: 'Hide everything by observer1' }).click();
  await expect(page.getByText('You hid observer1.')).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
  await page.getByTestId('decision-pending').click();
  await expect(page.getByText(/Named by Someone you hid/)).toBeVisible();
  await expect(page.getByTestId('change')).toBeVisible();
});

test('a practice photo can be reported once it has an answer', async ({ page, inat }) => {
  for (const o of inat.observations) o.user.login = 'bo';
  await page.goto('./new?learn=1');
  await page.getByTestId('group-any').click();
  await page.getByTestId('learn').click();
  await expect(page.getByTestId('show-me')).toBeVisible();
  await expect(page.getByTestId('to-report')).toHaveCount(0);
  await page.getByTestId('show-me').click();
  await page.getByTestId('to-report').click();
  await page.getByRole('button', { name: 'Hide everything by bo' }).click();
  await expect(page.getByText(/^You hid bo/)).toBeVisible();
  await page.goBack();
  await page.reload();
  await expect(page.getByText(/Photos by people you hid are left out/)).toBeVisible();
});

test('a feed of only hidden people says why it is empty', async ({ page, inat }) => {
  for (const o of inat.observations) o.user.login = 'bo';
  await downloadPack(page);
  await openSheet(page);
  await page.getByRole('button', { name: 'Hide everything by bo' }).click();
  await page.goBack();
  await expect(page.getByText(/someone you hid/)).toBeVisible();
  // iNaturalist has no more of these, so there is nothing to ask for.
  await expect(page.getByTestId('more')).toHaveCount(0);
});

/** Opens a feed that has lost its records to hiding, while iNaturalist has a new one and does not answer yet. */
async function emptied(page: Page, inat: INaturalist) {
  for (const o of inat.observations) o.user.login = 'bo';
  await downloadPack(page);
  await openSheet(page);
  await page.getByRole('button', { name: 'Hide everything by bo' }).click();
  await expect(page.getByText(/^You hid bo/)).toBeVisible();
  // Since then someone else has added a record.
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec('UPDATE pack SET exhausted = 0');
  await save(page, db);
  const [first] = inat.observations;
  inat.observations.push({ ...first!, id: 90, uuid: first!.uuid.replace(/.$/, 'f'), user: { ...first!.user, login: 'cy' } });
  // The app asks for more when it starts. This time the answer does not come.
  await page.route('**/v2/observations?*', (route) => route.abort());
  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await expect(page.getByTestId('more')).toHaveText('More like these');
}

test('a feed emptied by hiding someone can get more', async ({ page, inat }) => {
  await emptied(page, inat);
  await page.unroute('**/v2/observations?*');
  await page.getByTestId('more').click();
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
});

test('without a connection an emptied feed asks for one, and fills once it is back', async ({ page, context, inat }) => {
  await emptied(page, inat);
  await context.setOffline(true);
  await expect(page.getByText(/Connect to get more like these/)).toBeVisible();
  await expect(page.getByTestId('more')).toHaveCount(0);
  await page.unroute('**/v2/observations?*');
  await context.setOffline(false);
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
});

test('signing in comes with the rules for what is posted', async ({ page }) => {
  await page.goto('./settings');
  await expect(page.getByText(/^By signing in you agree to iNaturalist's Terms and Community Guidelines/)).toBeVisible();
  await expect(page.getByTestId('sign-in')).toHaveText('Agree and sign in with iNaturalist');
  await expect(page.getByRole('button', { name: 'Read the Terms' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Read the Community Guidelines' })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the sheet can be read and used by everyone, ${colorScheme}`, async ({ page, inat }) => {
    await page.emulateMedia({ colorScheme });
    await withComment(page, inat);
    await signIn(page);
    await openSheet(page);
    await page.getByRole('radio', { name: "bo's comment" }).click();
    await page.getByRole('radio', { name: 'Something else' }).click();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    // Large text is a narrower page to a browser.
    await page.setViewportSize({ width: 196, height: 420 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const clipped = await page.getByTestId('report').evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(clipped).toBeLessThanOrEqual(0);
  });
