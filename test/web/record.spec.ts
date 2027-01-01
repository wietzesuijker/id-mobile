import { expect } from '@playwright/test';
import { downloadPack, openPack, test } from './inaturalist';

test('a record brings its comments offline and links to its page, unless names are hidden', async ({ page, context, inat }) => {
  inat.observations[0]!.comments.push({
    uuid: 'c', created_at: '2026-08-03T10:00:00Z', body: 'Vespula, see the face', user: { login: 'bo' },
  });
  await context.route('https://www.inaturalist.org/**', (route) => route.fulfill({ body: 'The record' }));
  await downloadPack(page);
  await openPack(page);
  const link = page.getByRole('link', { name: 'Open on iNaturalist' });
  await expect(link).toHaveAttribute('href', 'https://www.inaturalist.org/observations/1');
  const box = (await link.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  const [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await expect(tab).toHaveURL('https://www.inaturalist.org/observations/1');
  await tab.close();
  await context.setOffline(true);
  await expect(link).toHaveCount(0);
  await expect(page.getByText('Vespula, see the face')).toBeVisible();
  await context.setOffline(false);

  await page.goto('./');
  await downloadPack(page, { blind: true });
  await page.getByTestId('pack-Everything').first().click();
  await expect(page.getByTestId('names-hidden')).toBeVisible();
  await expect(link).toHaveCount(0);
  await expect(page.getByText('Vespula, see the face')).toHaveCount(0);
});
