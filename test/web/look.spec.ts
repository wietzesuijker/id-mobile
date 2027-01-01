import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { damage, downloadPack, hoverfly, named, nameIt, openPack, signIn, test } from './inaturalist';

/** Every screen, in the settings people really use. Each is checked for accessibility and sideways overflow. */
const SETTINGS = {
  light: {},
  dark: { colorScheme: 'dark' },
  tablet: { viewport: { width: 1180, height: 820 } },
  'small phone': { viewport: { width: 320, height: 568 } },
  landscape: { viewport: { width: 740, height: 360 } },
} as const;

async function check(page: Page, name: string, setting: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/look/${test.info().project.name}-${setting}-${name}.png` });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect.soft(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect.soft(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
}

for (const [setting, use] of Object.entries(SETTINGS))
  test.describe(setting, () => {
    test.use(use);
    test('every screen', async ({ page, inat }) => {
      test.slow();
      await page.goto('./');
      await expect(page.getByText('Identify anywhere')).toBeVisible();
      await check(page, '1-first', setting);
      await signIn(page);
      await check(page, '2-settings', setting);
      await page.goto('./new');
      await check(page, '3-new', setting);
      inat.observations[0]!.identifications.push(named('expert', hoverfly, 50, 'Look at the eyes'));
      inat.observations[0]!.comments.push({
        uuid: 'c', created_at: '2026-08-03T10:00:00Z', body: 'Photo 2 shows the face', user: { login: 'bo' },
      });
      await downloadPack(page);
      await check(page, '4-home', setting);
      await openPack(page);
      await check(page, '5-pack', setting);
      await page.getByTestId('record').click();
      await check(page, '6-record', setting);
      await nameIt(page, 'vespula');
      await check(page, '7-broader', setting);
      await page.getByTestId('unsure').click();
      await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
      await page.getByTestId('name-it').click();
      await page.getByTestId('name-search').fill('y');
      await check(page, '8-search', setting);
      await page.getByTestId('compare-0').click();
      await expect(page.getByText('The one to name')).toBeVisible();
      await check(page, '8-compare', setting);
      await page.goBack();
      await page.getByTestId('result-0').click();
      await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
      await check(page, '9-undo', setting);
      inat.observations[1]!.identifications.push(named('expert', hoverfly, 51));
      await page.goto('./outbox');
      await page.getByTestId('send').click();
      await expect(page.getByTestId('outcome')).toBeVisible();
      await check(page, 'a-outbox', setting);
      await page.getByTestId('decision-held').click();
      await check(page, 'b-held', setting);
      await page.goto('./');
      await expect(page.getByTestId('outbox')).toBeVisible();
      await check(page, 'c-home', setting);
      await downloadPack(page, { blind: true });
      await page.getByTestId('pack-Everything').first().click();
      await expect(page.getByTestId('names-hidden')).toBeVisible();
      await check(page, 'd-hidden', setting);
      await nameIt(page, 'vulgaris');
      await check(page, 'e-reveal', setting);
      await damage(page);
      await page.goto('./');
      await page.getByTestId('pack-Everything').first().click();
      await expect(page.getByText('This screen stopped working')).toBeVisible();
      await check(page, 'f-failed', setting);
    });
  });
