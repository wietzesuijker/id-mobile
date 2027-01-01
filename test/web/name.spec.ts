import { expect } from '@playwright/test';
import { downloadPack, openPack, test } from './inaturalist';

test('offers species from nearby and the groups they are in', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await expect(page.getByTestId(/^compare-/)).toHaveCount(2);
  await page.getByText('Only sure it is one of the Ground Yellowjackets', { exact: true }).click();
  await page.getByTestId('unsure').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
});

test('does not offer species from nearby when the name is to be given first, since they are kin of the name on record', async ({ page }) => {
  await downloadPack(page, { blind: true });
  await openPack(page);
  await page.getByTestId('name-it').click();
  await expect(page.getByTestId('name-search')).toBeVisible();
  await expect(page.getByTestId(/^compare-/)).toHaveCount(0);
  await expect(page.getByText(/nearby|within|Only sure/)).toHaveCount(0);
});
