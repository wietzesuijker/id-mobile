import { renderHook, waitFor } from '@testing-library/react-native';
import { rich } from '../../src/core/colour';
import { GROUP } from '../../src/ui/Groups';
import { useGround } from '../../src/ui/questions';
import { taxon } from '../core/fixtures';

jest.mock('../../src/platform/mean', () => ({ meanColour: async () => null }));

test.each([
  ['its group', [1, 3], GROUP.Aves.mean],
  ['any life where it is in none of the groups', [1], GROUP.any.mean],
])('a photo that cannot be read stands on the colour of %s', async (_, ancestors, mean) => {
  const photo = { id: 900001, template: 'https://static.inaturalist.org/photos/900001/{size}.jpg', attribution: '' };
  const { result } = await renderHook(() => useGround(photo, photo.template, { ...taxon(900002, 'Turdus merula'), ancestors }));
  await waitFor(() => expect(result.current).toBe(rich(mean)));
});
