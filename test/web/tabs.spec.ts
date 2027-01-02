import { expect } from '@playwright/test';
import { decide, downloadPack, openPack, saved, test } from './inaturalist';

test('the newest tab takes over with everything saved, and the one before it can take it back', async ({ page, context }) => {
  await downloadPack(page);
  const second = await context.newPage();
  await second.goto('./');
  await expect(second.getByTestId('pack-Anything')).toBeVisible();
  await expect(page.getByText('Namely Wild is open in another tab')).toBeVisible();
  await expect(page.getByTestId('pack-Anything')).toBeHidden();

  await openPack(second);
  await decide(second, 'pass');
  await expect(second.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Use it here' }).click();
  await expect(second.getByText('Namely Wild is open in another tab')).toBeVisible();
  await expect(page.getByTestId('pack-Anything')).toBeVisible();
  expect((await saved(page)).exec('SELECT count(*) FROM decision')[0]?.values).toEqual([[1]]);
});

test('the window that sign-in comes back to leaves the app where it is', async ({ page, context }) => {
  await downloadPack(page);
  const back = await context.newPage();
  await back.goto('./oauth');
  await expect(back.getByText('Close that tab, then try again.')).toBeVisible();
  await expect(page.getByTestId('pack-Anything')).toBeVisible();
});

test('a tab that was still opening when the newest one asked hears it ask again', async ({ page, context }) => {
  await downloadPack(page);
  const second = await context.newPage();
  await second.addInitScript(() => {
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = () => { BroadcastChannel.prototype.postMessage = post; };
  });
  await second.goto('./');
  await expect(second.getByTestId('pack-Anything')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use it here' })).toBeVisible();
});

test('a tab that hears of another one too late stays open, because nobody waits for it', async ({ page }) => {
  await downloadPack(page);
  await page.evaluate(() => new BroadcastChannel('namely-wild').postMessage('open'));
  await page.waitForTimeout(1_000);
  await expect(page.getByTestId('pack-Anything')).toBeVisible();
});
