import { expect, type Locator } from '@playwright/test';
import { test } from './inaturalist';

test.use({ viewport: { width: 390, height: 844 } });

for (const [screen, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } })) {
  test(`every answer shows two whole species photos side by side on a ${screen}, about as large as the choices were`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./round');
    const choices = page.getByTestId(/^choice-/);
    const photos = page.getByTestId('reveal').getByRole('img');
    // Read at one moment, because they are still moving up.
    const boxes = (of: Locator) => of.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    for (const answer of [page.getByTestId('show-me'), choices.first(), choices.first(), choices.first()]) {
      const first = choices.first().locator('img');
      await first.waitFor();
      const [asked] = await boxes(first);
      await answer.click();
      await expect(photos).toHaveCount(2);
      await expect(async () => {
        const [one, other] = await boxes(photos);
        expect(one!.width).toBeCloseTo(other!.width, 0);
        expect(one!.height).toBeCloseTo(other!.height, 0);
        expect(one!.y).toBeCloseTo(other!.y, 0);
        expect(one!.height).toBeGreaterThan(asked!.height * 0.9);
      }).toPass();
      const next = page.getByTestId('next');
      await expect.poll(async () => (await boxes(photos))[1]!.bottom).toBeLessThanOrEqual((await next.boundingBox())!.y);
      await next.click();
    }
  });
}

test('the species shown take the width of the screen after it is turned', async ({ page }) => {
  await page.goto('./round');
  await page.getByTestId('show-me').click();
  const last = page.getByTestId('reveal').getByRole('img').last();
  const right = async () => { const box = (await last.boundingBox())!; return Math.round(box.x + box.width); };
  await expect.poll(right).toBe(390);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(right).toBe(844);
});

for (const [screen, viewport] of Object.entries({ 'small phone': { width: 375, height: 667 }, 'phone on its side': { width: 844, height: 390 } })) {
  test(`a ${screen} shows both species with their names at once, and they keep their sides`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./round');
    const choices = page.getByTestId(/^choice-/);
    await expect(choices).toHaveCount(2);
    const above = async (button: string, text: string) => {
      const name = (await page.getByText(text, { exact: true }).last().boundingBox())!;
      expect(name.y + name.height).toBeLessThanOrEqual((await page.getByTestId(button).boundingBox())!.y);
      return name.x;
    };
    const names = await choices.allInnerTexts();
    for (const button of ['show-me', 'next']) {
      await expect(async () => {
        expect(await above(button, names[0]!)).toBeLessThan(await above(button, names[1]!));
      }).toPass();
      if (button === 'show-me') await page.getByTestId(button).click();
    }
  });
}

test('the first round leads to learning a group', async ({ page }) => {
  await page.goto('./round');
  for (let i = 0; i < 8; i++) {
    await page.getByTestId('show-me').click();
    await page.getByTestId('next').click();
  }
  await page.getByTestId('choose-group').click();
  await expect(page.getByText('What do you want to learn?')).toBeVisible();
  await page.getByTestId('group-Aves').last().click();
  await page.getByTestId('learn').click();
  await expect(page).toHaveURL(/round\?feed=/);
});
