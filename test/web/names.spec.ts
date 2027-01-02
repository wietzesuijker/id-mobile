import { expect, type Page } from '@playwright/test';
import { common, downloadPack, german, hoverfly, named, decide, openPack, save, saved, SETTLED_MS, signIn, test } from './inaturalist';

/** Sends the four names, then lets iNaturalist's answer be an hour old. */
async function sendAll(page: Page) {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  for (const at of ['2 of 4', '3 of 4', '4 of 4']) {
    await decide(page, 'agree');
    await expect(page.getByText(at, { exact: true })).toBeVisible();
  }
  await decide(page, 'agree');
  await page.getByTestId('to-outbox').click();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('4 sent.', { timeout: SETTLED_MS });
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec('UPDATE sent_name SET read_at = NULL');
  await save(page, db);
}
const later = (login: string, t: typeof german, n: number, body = '') =>
  ({ ...named(login, t, n, body), created_at: '2027-03-01T10:00:00Z' });

test('shows what others said about the names that were sent, a different name first', async ({ page, inat }) => {
  await sendAll(page);
  const [first, second, third] = inat.observations;
  first!.identifications.push(later('bo', german, 60));
  second!.identifications.push(later('expert', hoverfly, 61, 'Look at the eyes'));
  third!.identifications.push(later('ann', common, 62));
  await page.goto('./outbox');
  const different = page.getByTestId('sent-disagreed');
  await expect(different).toContainText('You said German Yellowjacket, expert says Common Drone Fly');
  await expect(different).toContainText('Look at the eyes');
  await expect(page.getByTestId('sent-finer')).toContainText('ann got closer: Common Yellowjacket');
  await expect(page.getByTestId('sent-agreed')).toContainText('bo says so too');
  await expect(page.getByTestId('sent-waiting')).toHaveCount(1);
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  expect(await top('sent-disagreed')).toBeLessThan(await top('sent-finer'));
  expect(await top('sent-finer')).toBeLessThan(await top('sent-agreed'));

  await different.getByRole('button', { name: 'See the record' }).click();
  await expect(page.getByText('You said German Yellowjacket, expert says Common Drone Fly').last()).toBeVisible();
  await expect(page.getByTestId('change')).toBeVisible();

  await page.goto('./manifest.json');
  expect((await saved(page)).exec('SELECT count(*) FROM sent_name WHERE unseen')[0]?.values).toEqual([[0]]);
});

test('names whose records became research grade stand together, each once', async ({ page, inat }) => {
  await sendAll(page);
  const [first, second] = inat.observations;
  for (const o of [first!, second!]) o.quality_grade = 'research';
  first!.identifications.push(later('bo', german, 60));
  await page.goto('./outbox');
  await expect(page.getByText('Became research grade after your name', { exact: true })).toHaveCount(1);
  await expect(page.getByTestId('sent-agreed')).toHaveCount(1);
  await expect(page.getByTestId('sent-agreed')).toContainText('bo says so too');
  await expect(page.getByText('Others agreed', { exact: true })).toHaveCount(0);
});

test('a name that was withdrawn says so, also when its record became research grade', async ({ page, inat }) => {
  await sendAll(page);
  const [record] = inat.observations;
  record!.quality_grade = 'research';
  for (const i of record!.identifications) if (i.user.login === 'me') i.current = false;
  await page.goto('./outbox');
  await expect(page.getByTestId('sent-withdrawn')).toContainText('No longer on the record');
  await expect(page.getByText('Became research grade after your name', { exact: true })).toHaveCount(0);
});

test('removing every group keeps the names, sent or not', async ({ page }) => {
  await sendAll(page);
  await page.goto('./');
  await page.getByTestId('pack-Anything').click();
  await page.getByText('Look through them again').click();
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page.getByText(/^Common Yellowjacket\b.*\.$/).filter({ visible: true })).toBeVisible();
  await page.goto('./settings');
  await page.getByTestId('clear').click();
  await expect(page.getByText(/Names you have not sent stay/)).toBeVisible();
  await page.getByTestId('clear-now').click();
  await expect(page.getByTestId('clear')).toHaveCount(0);
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
  await expect(page.getByTestId('sent-waiting')).toHaveCount(3);
  const popup = page.waitForEvent('popup');
  await page.getByTestId('sent-waiting').first().click();
  expect((await popup).url()).toContain('inaturalist.org/observations/');
});
