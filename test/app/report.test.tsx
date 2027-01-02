import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ApiError } from '../../src/api/client';
import ReportSheet from '../../src/app/report/[uuid]';
import { germanica, identification, observation } from '../core/fixtures';

const photo = (id: number) => ({ id, template: `https://photos.test/${id}/{size}.jpg`, attribution: '' });
const comment = (login: string, id?: number, uuid = login) => ({ uuid, login, createdAt: '2027-01-01T00:00:00Z', body: `From ${login}`, ...(id && { id, userId: login === 'bo' ? 12 : 13 }) });

const mockRecord = observation(1, {
  observer: 'anna', observerId: 11, taxon: germanica, photos: [photo(1), photo(2)],
  comments: [comment('bo', 5), comment('bo', 6, 'bo2'), comment('me', 7), comment('early')],
  identifications: [{ ...identification('first', germanica), login: 'anna', id: 8, userId: 11 }, { ...identification('gone', germanica), login: 'cy', id: 9, current: false }],
});
const mockApp = { online: true, login: 'me' as string | null, api: { report: jest.fn() }, store: { hide: jest.fn() } };
let mockHidden: string[] = [];
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ uuid: 'u' }) }));
jest.mock('../../src/api/session', () => ({ CLIENT_ID: 'test' }));
jest.mock('../../src/ui/app-state', () => ({
  useApp: () => mockApp,
  useLive: () => ({ observation: mockRecord, hidden: mockHidden }),
}));

const open = () => render(
  <SafeAreaInsetsContext value={{ top: 0, right: 0, bottom: 0, left: 0 }}><ReportSheet /></SafeAreaInsetsContext>,
);
const labels = (name: RegExp) => screen.queryAllByRole('button', { name }).map((e) => e.props.accessibilityLabel);

test('only what others put there, and what iNaturalist can find again, can be reported', async () => {
  await open();
  for (const name of ['Photo 1 by anna', 'Photo 2 by anna', 'The record by anna', "bo's comment 1", "bo's comment 2", 'Name given by anna', "anna's account", "bo's account"])
    expect(screen.getByRole('radio', { name })).toBeTruthy();
  expect(screen.getAllByRole('radio')).toHaveLength(8);
});

test('someone just hidden can still be reported, without their words', async () => {
  mockHidden = ['bo', 'anna'];
  await open();
  mockHidden = [];
  for (const name of ['Photo 1 by anna', "bo's comment 1", 'Name given by anna', "bo's account"]) expect(screen.getByRole('radio', { name })).toBeTruthy();
  for (const name of ["bo's comment 1", 'Name given by anna']) {
    await fireEvent.press(screen.getByRole('radio', { name }));
    expect(screen.queryByText(/From (bo|anna)/)).toBeNull();
  }
});

test('a report that got no answer may have arrived, and a refused sign-in says what to do', async () => {
  await open();
  await fireEvent.press(screen.getByRole('radio', { name: 'The record by anna' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
  mockApp.api.report.mockRejectedValueOnce(new ApiError('offline', 'timed out', 408));
  await fireEvent.press(screen.getByRole('button', { name: 'Send the report' }));
  expect(screen.getByText(/may have arrived/)).toBeTruthy();
  mockApp.api.report.mockRejectedValueOnce(new ApiError('auth', 'no', 401));
  await fireEvent.press(screen.getByRole('button', { name: 'Send the report' }));
  expect(screen.getByText(/Sign out under Settings/)).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'The record by anna' })).toBeChecked();
});

test('the reasons fit what is reported', async () => {
  await open();
  await fireEvent.press(screen.getByRole('radio', { name: 'Photo 2 by anna' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Made by AI' }));
  expect(screen.getByRole('button', { name: 'Send the report' })).toBeEnabled();
  await fireEvent.press(screen.getByRole('radio', { name: 'The record by anna' }));
  expect(screen.queryByRole('radio', { name: 'Made by AI' })).toBeNull();
  expect(screen.getByRole('radio', { name: 'Breaks copyright' })).toBeTruthy();
  // A reason that no longer fits is no longer chosen.
  expect(screen.getByRole('button', { name: 'Send the report' })).toBeDisabled();
});

test('everyone on the record can be hidden, except whoever is signed in', async () => {
  await open();
  expect(labels(/^Hide everything by/)).toEqual([
    'Hide everything by anna', 'Hide everything by bo', 'Hide everything by early',
  ]);
});
