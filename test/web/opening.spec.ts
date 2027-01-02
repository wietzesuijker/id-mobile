import { expect } from '@playwright/test';
import { test } from './inaturalist';

const CODE = '**/_expo/static/js/**';

test('when its code cannot load, the page says so and can try again', async ({ page }) => {
  await page.route(CODE, (route) => route.fulfill({ status: 404 }));
  await page.goto('./');
  await expect(page.getByText('Namely Wild could not start.')).toHaveCSS('opacity', '1', { timeout: 500 });
  await page.screenshot({ path: `test-results/opening-${test.info().project.name}.png` });
  await page.unroute(CODE);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('show-me')).toBeVisible();
  await expect(page.locator('#opening')).toHaveCount(0);
});

test('on a slow line, the page says that it is opening', async ({ page }) => {
  let arrive = () => {};
  const late = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route(CODE, async (route) => { await late; await route.fallback(); });
  await page.goto('./', { waitUntil: 'commit' });
  await expect(page.getByText('Opening Namely Wild…')).toHaveCSS('opacity', '1');
  arrive();
  await expect(page.getByTestId('show-me')).toBeVisible();
});
