import { fireEvent, render, screen } from '@testing-library/react-native';
import { ApiError } from '../../src/api/client';
import { RoundEnd } from '../../src/ui/RoundEnd';
import { vespidae } from '../core/fixtures';

const mockBegin = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('../../src/ui/begin', () => ({ useBegin: () => mockBegin }));
jest.mock('../../src/ui/app-state', () => ({ useLive: () => ({ from: { filter: {} }, family: mockVespidae }) }));
const mockVespidae = vespidae;

test('a failed download can be tried again, and a family without waiting records cannot', async () => {
  await render(<RoundEnd asked={[]} picture={() => null as never} feed="feed" again={() => {}} />);
  mockBegin.mockRejectedValueOnce(new ApiError('offline', 'timed out', 408));
  await fireEvent.press(screen.getByTestId('name-family'));
  expect(screen.getByRole('alert')).toHaveTextContent(/did not answer/);

  mockBegin.mockResolvedValueOnce(null);
  await fireEvent.press(screen.getByTestId('name-family'));
  expect(screen.getByRole('alert')).toHaveTextContent(/No record of these waits/);
  expect(screen.queryByTestId('name-family')).toBeNull();
  expect(screen.getByTestId('choose-group')).toBeTruthy();
});
