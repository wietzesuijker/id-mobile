import { render, screen } from '@testing-library/react-native';
import { Offer } from '../../src/ui/Offer';
import { spoken } from '../../src/ui/TaxonName';
import { germanica } from '../core/helpers';

const dutch = { ...germanica, common: 'Duitse wesp', language: 'nl' as const };
const offer = (only: boolean) => <Offer offer={{ taxon: dutch, only, photos: [] }} index={0} onChoose={() => {}} onCompare={() => {}} />;

test('a name says its language, English too, and a scientific name says none', async () => {
  const said = (taxon: Parameters<typeof spoken>[0]) => (spoken(taxon) as { accessibilityLanguage?: string }).accessibilityLanguage;
  expect(said(dutch)).toBe('nl');
  expect(said({ ...germanica, common: 'German Yellowjacket', language: undefined })).toBe('en');
  expect(said({ ...dutch, common: null })).toBeUndefined();
});

test('a button with a name says its language, and a button with an English sentence does not', async () => {
  const { rerender } = await render(offer(false));
  expect(screen.getByRole('button').props.accessibilityLanguage).toBe('nl');
  await rerender(offer(true));
  expect(screen.getByRole('button').props.accessibilityLanguage).toBeUndefined();
});

test('a sentence marks a name in another language, and stays one piece around one in its own', async () => {
  const wasps = { ...germanica, rankLevel: 20, rank: 'genus' };
  const only = (taxon: typeof wasps) => <Offer offer={{ taxon, only: true, photos: [] }} index={0} onChoose={() => {}} onCompare={() => {}} />;
  const { rerender } = await render(only({ ...wasps, common: 'Papierwespen', language: 'nl' as const }));
  expect(screen.getByText('Papierwespen').props.lang).toBe('nl');
  await rerender(only({ ...wasps, common: 'Yellowjackets' }));
  expect(screen.queryByText('Yellowjackets')).toBeNull();
  expect(screen.getByText(/Only sure it is .*Yellowjackets/)).toBeTruthy();
});
