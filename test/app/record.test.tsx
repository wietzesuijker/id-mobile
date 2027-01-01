import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ObservationView } from '../../src/ui/ObservationView';
import { germanica, identification, observation, vespula } from '../core/fixtures';

jest.mock('../../src/ui/app-state', () => ({ useApp: () => ({ online: false }) }));
// Zooming needs native code. These stand-ins leave the photos and their labels.
jest.mock('react-native-gesture-handler', () => {
  const gesture = () => ({});
  return {
    GestureDetector: ({ children }: { children: unknown }) => children,
    usePanGesture: gesture, usePinchGesture: gesture, useSimultaneousGestures: gesture, useTapGesture: gesture,
  };
});
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  ReduceMotion: {},
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (value: unknown) => ({ value }),
  withTiming: (value: unknown) => value,
}));

const photo = (id: number) => ({ id, template: `https://photos.test/${id}/{size}.jpg`, attribution: '' });
const disputed = observation(1, {
  photos: [photo(1), photo(2)],
  taxon: germanica, notes: 'German Yellowjacket, I think',
  comments: [{ uuid: 'c', login: 'ann', createdAt: '2027-01-01T00:00:00Z', body: 'Vespula, see photo 2' }],
  identifications: [
    identification('first', vespula),
    identification('second', germanica, { body: 'Dots on the face' }),
  ],
});
const view = async (hidden: boolean) => {
  await render(
    <SafeAreaInsetsContext value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <ObservationView observation={disputed} stored={new Map()} hidden={hidden}>{null}</ObservationView>
    </SafeAreaInsetsContext>,
  );
  // Photos are drawn once the pager knows its size.
  await fireEvent(screen.getByText('1 / 2').parent!.parent!, 'layout', { nativeEvent: { layout: { width: 390, height: 400 } } });
};

test('a hidden name is neither shown nor read out', async () => {
  await view(true);
  expect(screen.getByText('What is it?')).toBeTruthy();
  expect(screen.getByLabelText('Photo 1 of 2, organism to name')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toMatch(/yellowjacket|vespula|dots on the face/i);
});

test('a comment shows who wrote it', async () => {
  await view(false);
  expect(screen.getByText('Vespula, see photo 2')).toBeTruthy();
  expect(screen.getByText(/^ann, /)).toBeTruthy();
});

test('the record reads out its name and opens to show who gave it', async () => {
  await view(false);
  expect(screen.getByLabelText('Photo 1 of 2, German Yellowjacket')).toBeTruthy();
  const record = screen.getByRole('button', { name: /^On record: German Yellowjacket/, expanded: false });
  expect(screen.queryByText('Dots on the face')).toBeNull();
  await fireEvent.press(record);
  expect(screen.getByRole('button', { expanded: true })).toBeTruthy();
  expect(screen.getByText('Dots on the face')).toBeTruthy();
});
