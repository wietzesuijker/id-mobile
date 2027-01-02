import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { Photo } from '../../src/core/types';
import { memoryStore } from '../core/helpers';
import { AppProvider } from '../../src/ui/app-state';
import { usePictures } from '../../src/ui/questions';

let mockOnline = true;
jest.mock('expo-network', () => ({ NetworkStateType: { CELLULAR: 'CELLULAR' }, useNetworkState: () => ({ isConnected: mockOnline, type: 'WIFI' }) }));
jest.mock('../../src/platform/photos', () => ({ photoFiles: {}, openPhoto: (uri: string) => uri }));
jest.mock('../../src/api/session', () => ({ signedInAs: async () => null, signOut: async () => {} }));

const photo = (id: number): Photo => ({ id, template: `https://photos/${id}/{size}.jpg` }) as Photo;

test('a saved photo is used in its own size, and without a connection in any size', async () => {
  const store = await memoryStore();
  await store.savePhoto(1, 'medium', 'file://small', 1);
  await store.savePhoto(2, 'large', 'file://big', 1);
  const wrapper = ({ children }: { children: ReactNode }) => <AppProvider store={store} initialLogin={null}>{children}</AppProvider>;
  const { result, rerender } = await renderHook(() => usePictures(), { wrapper });
  await waitFor(() => expect(result.current).toBeDefined());
  const shown = () => [1, 2].map((id) => (['medium', 'large'] as const).map((size) => result.current!(photo(id), size)));
  expect(shown()).toEqual([['file://small', 'https://photos/1/large.jpg'], ['file://big', 'file://big']]);

  mockOnline = false;
  await act(async () => rerender(undefined));
  expect(shown()).toEqual([['file://small', 'file://small'], ['file://big', 'file://big']]);
});
