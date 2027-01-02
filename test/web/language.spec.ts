import { expect } from '@playwright/test';
import { startPack, test } from './inaturalist';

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
    await page.goto('./');
    await expect(page.getByText('זברה מצויה', { exact: true }).last()).toHaveCSS('direction', 'ltr');
  });
});
