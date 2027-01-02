import { Text } from 'react-native';
import type { Taxon } from '../core/types';
import { T } from './primitives';
import { font } from './theme';

const SPECIES = 10;
const GENUS = 20;
const italic = (t: Taxon) => t.rankLevel > 0 && t.rankLevel <= GENUS;

export const plainName = (t: Taxon) => t.common ?? t.name;

/** Has a screen reader say a common name as its own language does: `lang` on the web, `accessibilityLanguage` on iOS. */
export function spoken({ common, language = 'en' }: Taxon) {
  // On the web, `lang` alone would turn the layout around for a Hebrew name.
  return common ? { lang: language, dir: 'ltr' as const, accessibilityLanguage: language } : {};
}

/** Ends a sentence with a group: "one of the Bumble Bees", or "in the genus Bombus" when it has no common name. */
export function Among({ taxon }: { taxon: Taxon }) {
  if (taxon.rankLevel <= SPECIES) return plainName(taxon);
  if (taxon.common) return `one of the ${taxon.common}`;
  return <>in the {taxon.rank} <Text style={italic(taxon) && { fontFamily: font.semiboldItalic }}>{taxon.name}</Text></>;
}

export function TaxonName({ taxon, large }: { taxon: Taxon; large?: boolean }) {
  const scientific = (
    <Text style={italic(taxon) ? { fontFamily: taxon.common ? font.italic : font.semiboldItalic } : undefined}>{taxon.name}</Text>
  );
  const rank = taxon.rankLevel === SPECIES ? null : taxon.rank;
  return (
    <>
      <T as={large ? 'heading' : 'strong'} accessibilityRole="text" {...spoken(taxon)}>{taxon.common ?? scientific}</T>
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
