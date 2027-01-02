import { expect } from '@playwright/test';
import { downloadPack, hoverfly, json, openPack, startPack, test } from './inaturalist';

test.use({ locale: 'fr-CA' });

test('species have names in the language of the phone, until another is chosen', async ({ page }) => {
  const first = page.getByTestId('choice-43335');
  await page.goto('./round');
  await expect(first).toContainText('Zèbre des Plaines');
  await expect(first).toHaveAttribute('lang', 'fr');

  await page.goto('./settings');
  const languages = page.getByRole('radiogroup', { name: 'Language' }).getByRole('radio');
  await expect(languages).toHaveText(['Français', 'English']);
  await expect(languages.first()).toBeChecked();
  const asked: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() === 'GET' && url.pathname.startsWith('/v2/')) asked.push(`${url.pathname} ${url.searchParams.get('locale')}`);
  });
  await page.getByTestId('other-languages').click();
  await page.getByRole('radio', { name: 'Nederlands' }).click();
  await expect(page.getByRole('radio', { name: 'Nederlands' })).toBeChecked();

  await page.goto('./round');
  await expect(first).toContainText('Steppezebra');
  await startPack(page);
  // The names that were already on the phone came again.
  expect(asked).toContain('/v2/taxa nl');
  expect(asked.filter((a) => !a.endsWith(' nl'))).toEqual([]);
});

test.describe('in Hebrew', () => {
  test.use({ locale: 'he-IL' });

  test('a line that starts with a name stays at the left', async ({ page }) => {
    await page.goto('./round');
    await expect(page.getByTestId('choice-43335')).toHaveAttribute('lang', 'he');
    await expect(page.getByRole('heading').first()).toHaveCSS('direction', 'ltr');
    await page.getByTestId('close-round').click();
    await expect(page.getByTestId('wall').getByText('זברה מצויה', { exact: true })).toHaveCSS('direction', 'ltr');
  });

  test('a group found by its name keeps the order of its words', async ({ page }) => {
    await page.route('**/v2/taxa/autocomplete*', (route) => json(route, { total_results: 1, results: [{ ...hoverfly, preferred_common_name: 'זברה' }] }));
    await page.goto('./new');
    await page.getByLabel('Search for a family, a genus or a species', { exact: true }).fill('equus');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^זברה, species/)).toHaveCSS('direction', 'ltr');
  });

  test('a comment follows the direction of its own language', async ({ page }) => {
    await downloadPack(page);
    await openPack(page);
    await page.getByTestId('name-it').click();
    await page.getByTestId('add-comment').click();
    await page.getByTestId('comment').fill('נקודות על הפנים.');
    await page.getByTestId('name-search').fill('vulgaris');
    await page.getByTestId('result-0').click();
    await page.getByTestId('keep').click();
    await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
    await page.goto('./outbox');
    await page.getByTestId('decision-pending').click();
    await expect(page.getByText('נקודות על הפנים.')).toHaveCSS('direction', 'rtl');
  });
});
