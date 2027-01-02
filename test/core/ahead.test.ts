import { ahead, cameWithinReach, isSlow, slowNow, timed, type Signal } from '../../src/sync/ahead';
import { identify, memoryStore, observation, pack, germanica } from './helpers';

const good: Signal = { chosen: null, cellular: false, saveData: false, slow: false };

test('all photos on a good connection, a few on mobile data, a slow one, or to save data', () => {
  expect(ahead(good)).toBeUndefined();
  for (const over of [{ cellular: true }, { saveData: true }, { slow: true }]) {
    expect(ahead({ ...good, ...over })).toBe(5);
    expect(ahead({ ...good, ...over, chosen: 'auto' })).toBe(5);
    expect(ahead({ ...good, ...over, chosen: 'all' })).toBeUndefined();
  }
  expect(ahead({ ...good, chosen: 'few' })).toBe(5);
});

test('slow is four photos in a row of more than five seconds', () => {
  expect(isSlow([])).toBe(false);
  expect(isSlow([6_000, 6_000, 6_000])).toBe(false);
  expect(isSlow([6_000, 6_000, 6_000, 5_000])).toBe(false);
  expect(isSlow([100, 6_000, 6_000, 6_000, 5_001])).toBe(true);
  expect(isSlow([6_000, 6_000, 6_000, 6_000, 100])).toBe(false);
});

test('only large photos are timed, and a quick failure does not count as a quick photo', async () => {
  let now = 0;
  let ms = 6_000;
  let works = true;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const files = timed({
    save: async () => {
      now += ms;
      if (!works) throw new Error('network');
      return { uri: '', bytes: 1 };
    },
    remove: async () => {},
  });
  const save = (size: 'large' | 'medium') => files.save({ photo: observation(1).photos[0]!, size }).catch(() => {});
  for (let i = 0; i < 4; i++) await save('medium');
  for (let i = 0; i < 3; i++) await save('large');
  expect(slowNow()).toBe(false);
  await save('large');
  expect(slowNow()).toBe(true);
  works = false;
  ms = 10;
  await save('large');
  expect(slowNow()).toBe(true);
  works = true;
  await save('medium');
  expect(slowNow()).toBe(true);
  await save('large');
  expect(slowNow()).toBe(false);
  jest.restoreAllMocks();
});

test('an answer brings the next record within reach, and a photo that failed before does not', async () => {
  const store = await memoryStore();
  const records = [1, 2, 3].map((id) => observation(id));
  await store.addPack(pack, records);
  const reach = async (n?: number) => cameWithinReach(store, (await store.packs())[0]!, n);
  await store.savePhoto(20, 'large', 'b', 1);
  expect(await reach(2)).toBe(false);
  await store.decide(records[0]!, identify(germanica));
  expect(await reach(2)).toBe(true);
  expect(await reach()).toBe(false);
});
