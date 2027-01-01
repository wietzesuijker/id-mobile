import { expect } from '@playwright/test';
import initSqlJs from 'sql.js';
import { FIRST_VERSION } from '../core/fixtures';
import { common, decide, downloadPack, german, ground, hoverfly, named, nameIt, openPack, signIn, test } from './inaturalist';

test('names a whole pack with no connection, then sends it', async ({ page, context, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await context.setOffline(true);

  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'drone');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'germanica');
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible();
  await decide(page, 'pass');
  await expect(page.getByText('All 4 done')).toBeVisible();
  await page.getByTestId('to-outbox').click();
  await expect(page.getByTestId('decision-pending')).toHaveCount(4);
  await expect(page.getByTestId('waiting')).toHaveText('4 waiting for a connection');
  expect(inat.identified).toEqual([]);

  await context.setOffline(false);
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('4 sent.');
  expect(inat.identified.map((i) => i.taxon_id).sort()).toEqual([german.id, hoverfly.id, german.id].sort());
  expect(inat.reviewed).toEqual([inat.observations[3]!.uuid]);
});

test('opens and shows photos with no connection after a reload', async ({ page, context }) => {
  await downloadPack(page);
  await page.waitForFunction(async () => {
    const shell = await caches.open('shell');
    return navigator.serviceWorker.controller && (await shell.keys()).some((r) => r.url.includes('/_expo/static/'));
  });
  await context.setOffline(true);
  await page.reload();
  await openPack(page);
  const loaded = () => page.locator('img').evaluateAll((all) => all.some((i) => (i as HTMLImageElement).naturalWidth === 800));
  await expect.poll(loaded).toBe(true);
});

test('an error answer is not kept as a photo', async ({ page, context }) => {
  let down = true;
  // Photos without an open licence may be shown but not read. Playwright allows all sites unless told otherwise.
  const headers = { 'Access-Control-Allow-Origin': 'https://www.inaturalist.org' };
  await context.route(/photos\/10\//, (route) => route.fulfill(down
    ? { status: 503, headers, contentType: 'text/html', body: 'busy' }
    : { headers, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>' }));
  await page.goto('./');
  await page.getByTestId('new-pack').click();
  await page.getByTestId('download').click();
  await expect(page.getByText('1 photo not on this phone yet')).toBeVisible();

  down = false;
  await page.getByRole('button', { name: 'Finish the download' }).click();
  await expect(page.getByText('Ready offline')).toBeVisible();
});

test('asks before sending a name the record has moved against', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();

  const [changed, gone] = inat.observations;
  changed!.identifications.push(named('expert', hoverfly, 50, 'Look at the eyes'));
  inat.observations = inat.observations.filter((o) => o !== gone);

  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('2 names held back for you to check.');
  expect(inat.identified).toEqual([]);

  await page.getByTestId('decision-held').filter({ hasText: 'Someone named it something else' }).click();
  await expect(page.getByTestId('held-reason')).toHaveText('Someone named it something else');
  await expect(page.getByText(hoverfly.preferred_common_name)).toBeVisible();
  await expect(page.getByText('Look at the eyes')).toBeVisible();
  await page.getByTestId('confirm').click();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
  expect(inat.identified).toEqual([{ observation_id: changed!.uuid, taxon_id: german.id }]);

  await page.getByTestId('decision-held').click();
  await expect(page.getByTestId('held-reason')).toHaveText('No longer on iNaturalist');
  await expect(page.getByTestId('confirm')).toBeHidden();
  await page.getByTestId('drop').click();
  await expect(page.getByTestId('decision-held')).toHaveCount(0);
});

for (const [answer, disagreement] of [['unsure', false], ['disagree', true]] as const)
  test(`a broader name is sent as ${answer}`, async ({ page, inat }) => {
    await signIn(page);
    await downloadPack(page);
    await openPack(page);
    await nameIt(page, 'vespula');
    await page.getByTestId(answer).click();
    await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
    await page.goto('./outbox');
    await page.getByTestId('send').click();
    await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
    expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: ground.id, disagreement }]);
  });

test('hides the existing name until you give yours', async ({ page }) => {
  await downloadPack(page, { blind: true });
  await openPack(page);
  await expect(page.getByTestId('names-hidden')).toBeVisible();
  await expect(page.getByText('Yellowjacket')).toHaveCount(0);
  await expect(page.getByTestId('agree')).toHaveCount(0);

  await nameIt(page, 'vulgaris');
  await expect(page.getByText('The name on record is something else.')).toBeVisible();
  await page.getByTestId('keep').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await expect(page.getByTestId('names-hidden')).toBeVisible();

  await page.goto('./settings');
  await expect(page.getByText(/Of 1 record you named before seeing the existing name, 0 matched it/)).toBeVisible();
});

test('undo brings back the observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('keeps the queue and asks for a new sign-in when the old one has expired', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.refuse = 401;
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('sign in again');
  await expect(page.getByTestId('sign-in-to-send')).toHaveText('Sign in to send 1');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('searches all of iNaturalist for a name the pack lacks', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('zzz');
  await expect(page.getByText('No name on this phone matches.')).toBeVisible();
  await page.getByTestId('search-all').click();
  await expect(page.getByTestId('result-0')).toContainText(hoverfly.preferred_common_name);
  await expect(page.getByText(common.name)).toHaveCount(0);
});

test('a double tap decides one observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.waitForTimeout(500);
  await page.getByTestId('agree').dblclick();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('undo brings back an earlier name and its comment', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('add-comment').click();
  await page.getByTestId('comment').fill('Dots on the face');
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous observation').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await page.getByTestId('decision-pending').click();
  await expect(page.getByText(`Yours: ${common.preferred_common_name}`)).toBeVisible();
  await expect(page.getByText('Dots on the face')).toBeVisible();
});

test('looking at the photos keeps what was typed', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('vulg');
  await page.getByTestId('look').click();
  await expect(page).toHaveURL(/photos/);
  await page.goBack();
  await expect(page.getByTestId('name-search')).toHaveValue('vulg');
});

test('compares a species with the photo while offline, then names it', async ({ page, context, inat }) => {
  await downloadPack(page);
  await context.setOffline(true);
  await openPack(page);
  await page.getByTestId('name-it').click();
  await page.getByTestId('name-search').fill('common');
  await expect(page.getByTestId('result-1')).toBeVisible();
  await expect(page.getByTestId(/^compare-/)).toHaveCount(1);
  await page.getByRole('button', { name: 'Compare with Common Yellowjacket' }).click();
  for (const file of ['10/large', '505/medium'])
    await expect.poll(() => page.locator(`img[src*="/${file}."]:visible`).evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([800]);
  await expect(page.getByText('(c) ann, some rights reserved')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('name-search')).toHaveValue('common');
  await page.getByText('Common Yellowjacket', { exact: true }).click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  expect(inat.identified).toEqual([]);
});

test('does not download everything when a typed group was never chosen', async ({ page }) => {
  await page.goto('./new');
  await page.getByLabel('Or one taxon, such as a family or genus', { exact: true }).fill('tenax');
  await page.getByTestId('download').click();
  await expect(page.getByText(/Choose what you mean by “tenax”/)).toBeVisible();
  await page.getByText(hoverfly.preferred_common_name).click();
  await page.getByTestId('download').click();
  await expect(page.getByTestId(`pack-${hoverfly.preferred_common_name}`)).toBeVisible();
});

test('a comment left unfinished is not sent with a later answer', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await nameIt(page, 'vespula');
  await page.getByTestId('unsure').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous observation').click();
  await page.getByTestId('name-it').click();
  await page.getByTestId('add-comment').click();
  await page.getByTestId('comment').fill('unfinished thought');
  await page.goBack();

  inat.observations[0]!.taxon = common;
  await page.goBack();
  await page.getByTestId('outbox').click();
  await page.getByTestId('send').click();
  await page.getByTestId('decision-held').click();
  await page.getByTestId('confirm').click();
  await page.getByTestId('unsure').click();
  await expect(page.getByTestId('change')).toBeVisible();
  await expect(page.getByText('unfinished thought')).toBeHidden();
  await page.goBack();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText('1 sent.');
  expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: ground.id, disagreement: false }]);
});

test('a change made while the name is on its way is refused out loud, and the pack stays put', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  let accept = () => {};
  inat.beforeAccept = () => new Promise<void>((resolve) => (accept = resolve));
  await page.goBack();
  await page.getByTestId('outbox').click();
  const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/identifications'));
  await page.getByTestId('send').click();
  await posted;
  await page.goBack();
  await page.getByTestId('pack-Everything').click();
  await page.getByLabel('Previous observation').click();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByTestId('refused')).toContainText('already on its way');
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  accept();
  await expect(page.getByText('You sent this')).toBeVisible();
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  expect(inat.identified.map((i) => i.taxon_id)).toEqual([german.id]);
});

test('a busy server does not sign anyone out', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.refuseToken = 429;
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('iNaturalist is busy');
  await expect(page.getByTestId('send')).toHaveText('Send 1 as me');
});

test('a second tab is refused instead of overwriting the first', async ({ page, context }) => {
  await downloadPack(page);
  const second = await context.newPage();
  await second.goto('./');
  await expect(second.getByText('ID Mobile is open in another tab.')).toBeVisible();
  await page.close();
  await second.reload();
  await expect(second.getByTestId('pack-Everything')).toBeVisible();
});

/** Runs in the page. */
const fillStorage = () => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function () { throw new DOMException('Full', 'QuotaExceededError'); };
  Object.assign(window, { makeRoom: () => { IDBObjectStore.prototype.put = put; } });
};

test('a pack that could not be saved says so', async ({ page }) => {
  await page.goto('./new');
  await expect(page.getByTestId('download')).toBeEnabled();
  await page.evaluate(fillStorage);
  await page.getByTestId('download').click();
  await expect(page.getByText('That could not be saved.')).toBeVisible();
});

test('a name that could not be saved is not kept or sent', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.evaluate(fillStorage);
  await decide(page, 'agree');
  await expect(page.getByTestId('refused')).toContainText('could not be saved');
  await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
  await nameIt(page, 'vulgaris');
  await expect(page.getByTestId('unsaved')).toContainText('could not be saved');
  await page.goBack();
  await page.evaluate(() => (window as unknown as { makeRoom(): void }).makeRoom());
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'pass');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  await expect(page.getByTestId('decision-pending')).toHaveCount(1);
});

test('a name caught mid-send by a reload may have arrived, and says so before it is taken back', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.beforeAccept = () => new Promise(() => {});
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('decision-sending')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('decision-pending')).toContainText('May already be sent');
  await page.getByTestId('decision-pending').click();
  await expect(page.getByTestId('maybe-sent')).toContainText('does not remove it there');
  await page.getByTestId('drop').click();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
});

test('the app opens with a full storage and a name caught mid-send', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.beforeAccept = () => new Promise(() => {});
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('decision-sending')).toBeVisible();
  await page.addInitScript(fillStorage);
  await page.goto('./');
  await expect(page.getByTestId('pack-Everything')).toBeVisible();
});

test('names from the first version open after the update, even with a full storage', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./favicon.ico');
  const bytes = await page.evaluate(() => new Promise<number[]>((resolve) => {
    const opening = indexedDB.open('id-mobile', 1);
    opening.onsuccess = () => {
      const read = opening.result.transaction('files').objectStore('files').get('db');
      read.onsuccess = () => { opening.result.close(); resolve(Array.from(read.result as Uint8Array)); };
    };
  }));
  const SQL = await initSqlJs();
  const old = new SQL.Database(Uint8Array.from(bytes));
  old.exec(FIRST_VERSION);
  await page.evaluate((b) => new Promise<void>((resolve) => {
    const opening = indexedDB.open('id-mobile', 1);
    opening.onsuccess = () => {
      const tx = opening.result.transaction('files', 'readwrite');
      tx.objectStore('files').put(Uint8Array.from(b), 'db');
      tx.oncomplete = () => { opening.result.close(); resolve(); };
    };
  }), Array.from(old.export()));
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
});

test('a name that was posted but could not be saved is not shown as on its way', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.goto('./outbox');
  inat.beforeAccept = () => page.evaluate(fillStorage);
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('could not save its progress');
  await expect(page.getByTestId('decision-sending')).toContainText('May already be sent');
  await page.getByTestId('decision-sending').click();
  await expect(page.getByTestId('maybe-sent')).toBeVisible();
  await expect(page.getByText('On its way to iNaturalist.')).toHaveCount(0);
});

test('a held name can only be settled where the change is shown', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  inat.observations[0]!.identifications.push(named('expert', hoverfly, 50));
  await page.goto('./outbox');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toContainText('1 name held back');

  await page.goto('./');
  await page.getByTestId('pack-Everything').click();
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await page.getByLabel('Previous observation').click();
  await expect(page.getByTestId('to-review')).toBeVisible();
  for (const id of ['agree', 'pass', 'name-it']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.waitForTimeout(500);
  for (const key of ['a', 'r', 'i']) await page.keyboard.press(key);
  await page.getByTestId('to-review').click();
  await expect(page.getByTestId('held-reason')).toBeVisible();
  await expect(page.getByText('expert', { exact: false }).first()).toBeVisible();
});

test('holding a key down decides one observation', async ({ page }) => {
  await downloadPack(page);
  await openPack(page);
  await page.waitForTimeout(500);
  await page.keyboard.down('a');
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(500);
    await page.keyboard.down('a');
  }
  await page.keyboard.up('a');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
});

test('a name chosen while a send brings in a rival name is held, not sent over it', async ({ page, inat }) => {
  await signIn(page);
  await downloadPack(page);
  await openPack(page);
  await decide(page, 'agree');
  await expect(page.getByText('2 of 4', { exact: true })).toBeVisible();
  await decide(page, 'agree');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  inat.observations[1]!.identifications.push(named('expert', hoverfly, 50));
  let accept = () => {};
  inat.beforeAccept = () => new Promise<void>((resolve) => (accept = resolve));
  await page.goto('./outbox');
  const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/identifications'));
  await page.getByTestId('send').click();
  await posted;

  await page.getByTestId('decision-pending').click();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('name-search')).toBeVisible();
  accept();
  await (await posted).response();
  await page.waitForTimeout(500);
  await page.getByTestId('name-search').fill('vulgaris');
  await page.getByTestId('result-0').click();
  await expect(page.getByText(`Yours: ${common.preferred_common_name}`)).toBeVisible();
  await page.goBack();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('outcome')).toHaveText(/^1 name held back/);
  expect(inat.identified).toEqual([{ observation_id: inat.observations[0]!.uuid, taxon_id: german.id }]);
});
