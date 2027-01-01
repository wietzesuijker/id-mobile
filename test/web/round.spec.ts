import { expect } from '@playwright/test';
import { test } from './inaturalist';

test.use({ viewport: { width: 390, height: 844 } });

test('every answer is shown as two species side by side, at the same size', async ({ page }) => {
  await page.goto('./round');
  const choices = page.getByTestId(/^choice-/);
  const photos = page.getByTestId('reveal').getByRole('img');
  for (const answer of [page.getByTestId('show-me'), choices.first(), choices.first(), choices.first()]) {
    await answer.click();
    await expect(photos).toHaveCount(2);
    // Read at one moment, because they are still moving up.
    const [one, other] = await photos.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    expect(one!.width).toBeCloseTo(other!.width, 0);
    expect(one!.height).toBe(other!.height);
    expect(one!.y).toBe(other!.y);
    await page.getByTestId('next').click();
  }
});

test('the species shown take the width of the screen after it is turned', async ({ page }) => {
  await page.goto('./round');
  await page.getByTestId('show-me').click();
  const last = page.getByTestId('reveal').getByRole('img').last();
  const right = async () => { const box = (await last.boundingBox())!; return Math.round(box.x + box.width); };
  await expect.poll(right).toBe(390);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(right).toBe(844);
});
