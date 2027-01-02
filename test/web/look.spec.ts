import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { damage, decide, downloadPack, hoverfly, named, nameIt, openPack, SETTLED_MS, signIn, test } from './inaturalist';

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
      test.setTimeout(120_000);
      await page.goto('./');
      await expect(page.getByTestId('show-me')).toBeVisible();
      await check(page, '1-first', setting);
      await page.getByTestId('show-me').click();
      await check(page, '2-answer', setting);
      for (let i = 1; i < 8; i++) {
        await page.getByTestId('next').click();
        await page.getByTestId('show-me').click();
      }
      await page.getByTestId('next').click();
      await expect(page.getByTestId('round-end')).toBeVisible();
      await check(page, '3-round-end', setting);
      await signIn(page, true);
      await check(page, '4-settings', setting);
      await page.goto('./new');
      await check(page, '5-groups', setting);
      await page.getByTestId('group-any').last().click();
      await check(page, '6-new', setting);
      await downloadPack(page);
      await check(page, '7-home', setting);
      await openPack(page);
      await check(page, '8-record', setting);
      await nameIt(page, 'vespula');
      await check(page, '9-broader', setting);
      await page.getByTestId('unsure').click();
      await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
      await page.getByTestId('name-it').click();
      await page.getByTestId('name-search').fill('y');
      await check(page, 'a-search', setting);
      await page.getByTestId('compare-0').click();
      await expect(page.getByText('The one to name')).toBeVisible();
      await check(page, 'b-compare', setting);
      await page.goBack();
      await page.getByTestId('result-0').click();
      await expect(page.getByTestId('keep')).toBeVisible();
      await check(page, 'c-two-names', setting);
      await page.getByTestId('keep').click();
      await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
      await check(page, 'd-undo', setting);
      await page.getByTestId('previous').click();
      await check(page, 'e-answered', setting);
      inat.observations[1]!.identifications.push(named('expert', hoverfly, 51, 'Look at the eyes'));
      inat.observations[1]!.comments.push({
        uuid: 'c', created_at: '2026-08-03T10:00:00Z', body: 'Photo 2 shows the face', user: { login: 'bo' },
      });
      await page.goto('./outbox');
      await expect(page.getByTestId('decision-held')).toBeVisible();
      await expect(page.getByTestId('sent-waiting')).toBeVisible();
      await check(page, 'f-names', setting);
      await page.getByTestId('decision-held').click();
      await page.getByTestId('record').click();
      await check(page, 'g-held', setting);
      await page.goto('./');
      await expect(page.getByTestId('outbox')).toBeVisible();
      await check(page, 'h-home', setting);
      await page.getByTestId('pack-Anything').click();
      for (const at of ['3 of 4', '4 of 4']) {
        await expect(page.getByText(at, { exact: true })).toBeVisible();
        await decide(page, 'pass');
      }
      await expect(page.getByTestId('feed-end')).toBeVisible();
      await check(page, 'i-feed-end', setting);
      await page.getByTestId('undo').click();
      await expect(page.getByText('4 of 4', { exact: true })).toBeVisible();
      await damage(page);
      await page.goto('./');
      await page.getByTestId('pack-Anything').click();
      await expect(page.getByText('This screen stopped working')).toBeVisible();
      await check(page, 'j-failed', setting);
    });
  });

test('a slow tap on a control does not select its words', async ({ page }) => {
  await page.goto('./settings');
  const words = (text: string) => page.getByText(text, { exact: true }).last();
  await expect(words('Everything')).toHaveCSS('-webkit-user-select', 'none');
  await page.goto('./new');
  await expect(words('Birds')).toHaveCSS('-webkit-user-select', 'none');
  await expect(words('What do you know?')).not.toHaveCSS('-webkit-user-select', 'none');
});

test('the page takes its colour from the photo as soon as the photo has been read', async ({ page, context }) => {
  const green = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQaDAAAAGUANHragfEAAAAAElFTkSuQmCC';
  await context.route(/\/photos\/\d+\//, (route) =>
    route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: Buffer.from(green, 'base64') }));
  await page.goto('./new?group=any');
  await page.getByTestId('download').click();
  await expect(page).toHaveURL(/\/pack\//);
  await expect.poll(() => page.getByText(/^1 of \d+$/).evaluate((text) => {
    let at: Element | null = text;
    while (at && getComputedStyle(at).backgroundColor === 'rgba(0, 0, 0, 0)') at = at.parentElement;
    const [red, grass, blue] = getComputedStyle(at!).backgroundColor.match(/\d+/g)!.map(Number);
    return grass! > red! && grass! > blue!;
  })).toBe(true);
});

test('the browser bars and the back arrow follow the colour of the screen', async ({ page }) => {
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const tag = () => page.locator('meta[name=theme-color]').first().getAttribute('content');
  await page.goto('./settings');
  const brand = await ground();
  const plainTag = await tag();
  await page.goto('./new');
  await expect.poll(ground).toBe(brand);
  const back = page.getByRole('link', { name: 'Namely Wild, back' }).locator('svg').last();
  const before = await back.getAttribute('stroke');
  const target = await page.getByRole('link', { name: 'Namely Wild, back' }).boundingBox();
  expect(Math.min(target!.width, target!.height)).toBeGreaterThanOrEqual(48);
  await page.getByTestId('group-Aves').last().click();
  await expect.poll(ground).not.toBe(brand);
  expect(await tag()).not.toBe(plainTag);
  await expect(back).not.toHaveAttribute('stroke', before!);
  await page.getByRole('link', { name: 'Namely Wild, back' }).click();
  await page.getByTestId('close-round').click();
  await expect.poll(ground).not.toBe(brand);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect.poll(ground).toBe(brand);
  expect(await tag()).toBe(plainTag);
});

const SPOKEN = [
  {
    language: 'Spanish', locale: 'es-MX', code: 'es', notSure: 'No sé, muéstrame', first: '1 de 4', second: '2 de 4',
    unsure: 'Quizás. Solo sé que es del grupo Ground Yellowjackets', setting: 'Idioma', itself: 'Español',
  },
  {
    language: 'French', locale: 'fr-CA', code: 'fr', notSure: 'Je ne sais pas, montre-moi', first: '1 sur 4', second: '2 sur 4',
    unsure: 'Peut-être. Ma seule certitude : le groupe Ground Yellowjackets', setting: 'Langue', itself: 'Français',
  },
];
for (const { language, locale, code, notSure, first, second, unsure, setting, itself } of SPOKEN)
  test.describe(`in ${language}`, () => {
    test.use({ locale, viewport: { width: 360, height: 740 } });

    test(`the app speaks ${language} on a first round, when a record is named and in its settings`, async ({ page }) => {
      const look = language.toLowerCase();
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.getByTestId('show-me')).toHaveText(notSure);
      await check(page, '1-first', look);
      await page.getByTestId('show-me').click();
      await expect(page.getByTestId('next')).toBeVisible();
      await check(page, '2-answer', look);

      await page.goto('./new?group=any');
      await page.getByTestId('download').click();
      await expect(page.getByText(first, { exact: true })).toBeVisible({ timeout: SETTLED_MS });
      await check(page, '3-record', look);
      await nameIt(page, 'vespula');
      await expect(page.getByTestId('unsure')).toContainText(unsure);
      await check(page, '4-broader', look);
      await page.getByTestId('unsure').click();
      await expect(page.getByText(second, { exact: true })).toBeVisible();

      await page.goto('./settings');
      await expect(page.getByRole('radiogroup', { name: setting }).getByRole('radio', { name: itself })).toBeChecked();
      await check(page, '5-settings', look);
    });
  });
