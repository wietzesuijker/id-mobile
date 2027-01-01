import { Text } from 'react-native';
import type { Taxon } from '../core/types';
import { T } from './primitives';
import { font } from './theme';

/** Genus and below are set in italics. */
const italic = (t: Taxon) => t.rankLevel > 0 && t.rankLevel <= 20;

export const plainName = (t: Taxon) => t.common ?? t.name;

export function TaxonName({ taxon, large }: { taxon: Taxon; large?: boolean }) {
  const scientific = (
    <Text style={italic(taxon) ? { fontFamily: font.italic } : undefined}>{taxon.name}</Text>
  );
  return (
    <>
      <T as={large ? 'heading' : 'strong'} accessibilityRole="text">{taxon.common ?? scientific}</T>
      <T as="small" tone="quiet">
        {taxon.rank}
        {taxon.common ? <> {scientific}</> : null}
      </T>
    </>
  );
}
