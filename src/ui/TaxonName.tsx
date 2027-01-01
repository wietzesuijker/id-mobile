import { Text } from 'react-native';
import type { Taxon } from '../core/types';
import { T } from './primitives';
import { font } from './theme';

const SPECIES = 10;
const GENUS = 20;
const italic = (t: Taxon) => t.rankLevel > 0 && t.rankLevel <= GENUS;

export const plainName = (t: Taxon) => t.common ?? t.name;

export function TaxonName({ taxon, large }: { taxon: Taxon; large?: boolean }) {
  const scientific = (
    <Text style={italic(taxon) ? { fontFamily: taxon.common ? font.italic : font.semiboldItalic } : undefined}>{taxon.name}</Text>
  );
  const rank = taxon.rankLevel === SPECIES ? null : taxon.rank;
  return (
    <>
      <T as={large ? 'heading' : 'strong'} accessibilityRole="text">{taxon.common ?? scientific}</T>
      {rank || taxon.common ? (
        <T as="small" tone="quiet">
          {rank}
          {rank && taxon.common ? ' ' : null}
          {taxon.common ? scientific : null}
        </T>
      ) : null}
    </>
  );
}
