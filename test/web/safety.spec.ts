/** What was given is kept once and sent once, whatever the browser, the network or the person does in between. */
import { expect, type Page } from '@playwright/test';
import { MIGRATIONS } from '../../src/db/db';
import { FIRST_VERSION } from '../core/fixtures';
import {
  damage, decide, downloadPack, fillStorage, hoverfly, named, nameIt, openPack, save, saved, SETTLED_MS, signIn, test,
} from './inaturalist';

test('names from the first version open after the update, even with a full storage', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./manifest.json');
  const old = await saved(page);
  old.exec(FIRST_VERSION);
  await save(page, old);
  await page.addInitScript(fillStorage);
  await page.goto('./');
  await page.getByTestId('pack-Everything').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByTestId('refused')).toContainText('could not be saved');
  await page.evaluate(() => (window as unknown as { makeRoom(): void }).makeRoom());
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(2);
  await page.goto('./manifest.json');
  expect((await saved(page)).exec('PRAGMA user_version')[0]!.values).toEqual([[MIGRATIONS.length]]);
});

test('deleting a pack after a save that failed leaves nothing of it behind', async ({ page }) => {
  await downloadPack(page);
  await page.evaluate(fillStorage);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByTestId('refused')).toContainText('could not be saved');
  await page.evaluate(() => (window as unknown as { makeRoom(): void }).makeRoom());
  // Not a reload, which would open the database afresh.
  await page.goBack();
  await page.getByRole('button', { name: 'Delete Everything' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('pack-Everything')).toHaveCount(0);
  await page.goto('./manifest.json');
  const db = await saved(page);
  for (const table of ['pack', 'pack_item', 'checklist'])
    expect(db.exec(`SELECT count(*) FROM ${table}`)[0]!.values).toEqual([[0]]);
});

test('a pack whose photos were deleted on iNaturalist can be finished', async ({ page, context, inat }) => {
  await context.route(/photos\/\d+\/large/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('./');
  await page.getByTestId('new-pack').click();
  await page.getByTestId('download').click();
  await expect(page.getByRole('button', { name: 'Finish the download' })).toBeVisible({ timeout: SETTLED_MS });
  await openPack(page);
  await decide(page, 'agree');
  await page.goBack();
  inat.observations = inat.observations.map((o) => ({ ...o, photos: [] }));
  await page.getByRole('button', { name: 'Finish the download' }).click();
  await expect(page.getByText('1 of 1 done')).toBeVisible();

  await page.getByTestId('pack-Everything').click();
  await page.getByRole('button', { name: 'Look through them again' }).click();
  await expect(page.getByText('no longer on iNaturalist')).toBeVisible();
  await page.screenshot({ path: 'test-results/no-photos.png' });
  await page.goto('./outbox');
  await page.getByTestId('decision-pending').click();
  await page.getByTestId('drop').click();
  await expect(page.getByTestId('decision-pending')).toHaveCount(0);
  await page.goto('./');
  await expect(page.getByText('0 of 0 done')).toBeVisible();
  await page.screenshot({ path: 'test-results/empty-home.png' });
  await page.getByTestId('pack-Everything').click();
  await expect(page.getByText('Nothing left in this pack')).toBeVisible();
  await page.screenshot({ path: 'test-results/empty-pack.png' });
});

test('a tap meant for a photo that has just been replaced names nothing', async ({ page, context, inat }) => {
  await context.route(/photos\/10\/large/, (r) => r.fulfill({ status: 404, body: '' }));
  inat.observations = inat.observations.slice(0, 1);
  await page.goto('./');
  await page.getByTestId('new-pack').click();
  await page.getByTestId('download').click();
  await expect(page.getByRole('button', { name: 'Finish the download' })).toBeVisible({ timeout: SETTLED_MS });
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await context.route(/v2\/observations\?.*[?&]id=/, async (r) => { await held; await r.fallback(); });
  inat.observations = inat.observations.map((o) => ({
    ...o, photos: o.photos.map((p) => ({ ...p, id: 99, url: p.url.replace('/10/', '/99/'), attribution: 'The new photo' })),
  }));
  await page.getByRole('button', { name: 'Finish the download' }).click();
  await page.getByTestId('pack-Everything').click();
  await expect(page.getByTestId('agree')).toBeVisible();
  await page.waitForTimeout(600);
  const tapped = page.evaluate(() => new Promise<void>((done) => {
    new MutationObserver((_, watch) => {
      if (!document.body.innerText.includes('The new photo')) return;
      watch.disconnect();
      document.querySelector<HTMLElement>('[data-testid=agree]')?.click();
      done();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }));
  answer();
  await tapped;
  await page.waitForTimeout(600);
  await expect(page.getByTestId('undo')).toHaveCount(0);
  await decide(page, 'agree');
  await expect(page.getByTestId('undo')).toBeVisible();
});

test('a species photo that cannot be had leaves the pack ready, and can be asked for later', async ({ page, context }) => {
  await context.route(/photos\/505\/medium/, (r) => r.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'no' }));
  await downloadPack(page);
  await expect(page.getByText('Finish the download')).toHaveCount(0);
  const button = (await page.getByRole('button', { name: 'Get the missing species photos' }).boundingBox())!;
  const bin = (await page.getByRole('button', { name: 'Delete Everything' }).boundingBox())!;
  expect(bin.y + bin.height).toBeLessThanOrEqual(button.y);
  await context.unroute(/photos\/505\/medium/);
  await page.getByText('Get the missing species photos').click();
  await expect(page.getByText('Get the missing species photos')).toHaveCount(0);
  await expect(page.getByText('Ready offline')).toBeVisible();
});

/** Signs in as someone else from here on, and notes which token each name is posted with. */
async function asOther(page: Page, posts: string[]) {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  await page.route('https://www.inaturalist.org/users/api_token', (r) => r.fulfill({ json: { api_token: 'jwt-other' }, headers }));
  await page.route('https://api.inaturalist.org/v2/users/me**', (r) =>
    r.fulfill({ json: { total_results: 1, results: [{ id: 2, login: 'other' }] }, headers }));
  await page.route('https://api.inaturalist.org/v2/identifications', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    posts.push(r.request().headers().authorization ?? 'none');
    return r.fulfill({ json: { results: [{ id: 1 }] }, headers });
  });
}

test('the name on the send button is the account the names go out under', async ({ page }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  // A browser forgets the sign-in when the tab closes.
  await page.evaluate(() => sessionStorage.clear());
  const posts: string[] = [];
  await asOther(page, posts);
  await page.goto('./settings');
  await page.evaluate(fillStorage);
  await page.getByTestId('sign-in').click();
  await expect(page.getByText('other', { exact: false }).first()).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('send')).toContainText('as other');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 sent');
  expect(posts).toEqual(['jwt-other']);
});

test('another account sees the name that was sent from this phone, and its own goes out beside it', async ({ page }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 sent');
  await page.evaluate(() => sessionStorage.clear());
  const posts: string[] = [];
  await asOther(page, posts);
  await page.goto('./settings');
  await page.getByTestId('sign-in').click();
  await expect(page.getByText('Signed in as other')).toBeVisible();
  await page.goto('./');
  await page.getByTestId('pack-Everything').click();
  await page.getByLabel('Previous observation').click();
  await expect(page.getByText('Sent to iNaturalist')).toBeVisible();
  await page.getByRole('button', { name: /^On record/ }).click();
  await expect(page.getByText(/^me, /)).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 sent');
  expect(posts).toEqual(['jwt-other']);
});

/** Gives one name and sends it, and the page reloads before iNaturalist answers. */
async function cutOff(page: Page, inat: { beforeAccept: (() => Promise<unknown>) | null }) {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  const posts = { arrived: 0 };
  inat.beforeAccept = () => (++posts.arrived === 1 ? new Promise(() => {}) : Promise.resolve());
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect.poll(() => posts.arrived).toBe(1);
  await page.reload();
  return posts;
}

test('a cut-off name taken back and given again is not posted twice', async ({ page, inat }) => {
  const posts = await cutOff(page, inat);
  await page.getByTestId('decision-pending').click();
  await page.getByTestId('drop').click();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
  await page.goto('./');
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByText('Your earlier choice may already be sent')).toBeVisible();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('an earlier one may still arrive');
  expect(posts.arrived).toBe(1);
});

test('a cut-off name that was held and confirmed is not posted twice', async ({ page, inat }) => {
  const posts = await cutOff(page, inat);
  inat.observations[0]!.identifications.push(named('expert', hoverfly, 50));
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 name held back');
  await page.getByTestId('decision-held').click();
  await expect(page.getByTestId('maybe-sent')).toContainText('does not remove it there');
  await page.getByTestId('confirm').click();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('an earlier one may still arrive');
  expect(posts.arrived).toBe(1);
});

test('nobody else can sign in while names are going out', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  let accept = () => {};
  inat.beforeAccept = () => new Promise<void>((resolve) => { accept = resolve; });
  await page.goto('./');
  await page.getByTestId('outbox').click();
  await page.getByTestId('send').click();
  await expect(page.getByText('Sending')).toBeVisible();
  await page.goBack();
  await page.getByLabel('Settings').click();
  await page.getByText('Sign out').click();
  await expect(page.getByTestId('sign-in')).toBeDisabled();
  accept();
  await expect(page.getByTestId('sign-in')).toBeEnabled();
});

test('a pack with a record that cannot be drawn says so, and the names given stay within reach', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await damage(page);
  await page.goto('./');
  await page.getByTestId('pack-Everything').click();
  await expect(page.getByText('This screen stopped working')).toBeVisible();
  await page.context().route('https://github.com/**', (route) => route.fulfill({ body: '' }));
  const opening = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Report this problem' }).click();
  const popup = await opening;
  await popup.waitForURL('https://github.com/**');
  const issue = new URL(popup.url());
  expect(issue.pathname).toBe('/wietzesuijker/id-mobile/issues/new');
  expect(issue.searchParams.get('body')).toMatch(/ID Mobile \d+\.\d+\.\d+, Mozilla.+\nTypeError: /);
  await page.getByRole('link', { name: 'ID Mobile, back' }).click();
  await page.getByTestId('outbox').click();
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('the names given stay within reach when the home screen cannot be drawn', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  // A page of the site that does not run the app, so nothing saves over the change.
  await page.goto('./manifest.json');
  const db = await saved(page);
  db.exec(`UPDATE pack SET filter = '{"group":'`);
  await save(page, db);
  await page.goto('./');
  await expect(page.getByRole('alert')).toHaveText('This screen stopped working');
  // A phone on its side at 200%.
  await page.setViewportSize({ width: 370, height: 180 });
  await page.getByTestId('to-outbox').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('to-outbox')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('to-outbox').click();
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('an app that cannot start says so, and opens again with the names given', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  // Thrown above the screens, where the network state is followed.
  await page.addInitScript(() => {
    const listen = window.addEventListener.bind(window);
    window.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'online' && !sessionStorage.getItem('repaired')) throw new Error('no network state');
      listen(type, listener, options);
    };
  });
  await page.goto('./');
  await expect(page.getByRole('alert')).toHaveText('The app stopped working');
  await page.evaluate(() => sessionStorage.setItem('repaired', 'yes'));
  await page.getByTestId('reload').click();
  await expect(page.getByTestId('outbox')).toContainText('1');
});
