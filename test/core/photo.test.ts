import { credit } from '../../src/core/photo';

const of = (attribution: string) => credit({ id: 1, template: '', attribution });

test('a credit keeps who made the photo and the licence', () => {
  expect(of('(c) Ana Silva, some rights reserved (CC BY-NC), uploaded by Ana Silva')).toBe('© Ana Silva, CC BY-NC');
  expect(of('(c) Ana Silva, all rights reserved')).toBe('© Ana Silva, all rights reserved');
  expect(of('no rights reserved')).toBe('No rights reserved');
});
