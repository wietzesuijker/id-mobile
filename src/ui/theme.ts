import { createContext, useContext, useEffect, useState } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';
import { palette, type Palette } from '../core/colour';
import { meanColour } from '../platform/mean';

/** The colour of the app where there is no photo to take one from. */
export const BRAND = '#F4A3B8';

const WARN = {
  light: { warn: '#7A1F00', warnTint: '#FFE8DC' },
  dark: { warn: '#FFC9AE', warnTint: '#4A1A08' },
};
export type Theme = Palette & { warn: string; warnTint: string };

const made = new Map<string, Theme>();
export function themeOf(colour: string, night: boolean): Theme {
  const key = `${colour} ${night}`;
  let theme = made.get(key);
  if (!theme) {
    const p = palette(colour, night);
    made.set(key, (theme = { ...p, ...WARN[p.dark ? 'dark' : 'light'] }));
  }
  return theme;
}

/** The colour everything below stands on. */
export const Ground = createContext(BRAND);

export const useTheme = (): Theme => themeOf(useContext(Ground), useColorScheme() === 'dark');

const means = new Map<string, string>();
/** The mean colour of a photo on this phone, undefined until it is known and null when it cannot be read. */
export function useMean(uri: string | null | undefined): string | null | undefined {
  const [found, setFound] = useState<{ uri: string; colour: string }>();
  // React Compiler remembers what `means` said for an address, so a colour that comes later has to come through state.
  const mean = uri ? (found?.uri === uri ? found.colour : means.get(uri)) : null;
  useEffect(() => {
    if (!uri || means.has(uri)) return;
    let gone = false;
    meanColour(uri).catch(() => null).then((read) => {
      const colour = read ?? '';
      means.set(uri, colour);
      if (!gone) setFound({ uri, colour });
    });
    return () => { gone = true; };
  }, [uri]);
  return mean === '' ? null : mean;
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const radius = 2;
/** Where a cropped photo of a species is cut: most animals have their head in the upper part. */
export const HEAD = { top: '20%', left: '50%' } as const;
export const TOUCH = 48;
const WIDE = 840;

/** A name in letters the fonts lack falls back to the system's. Native does this alone, a browser has to be told. */
const family = (name: string) => (Platform.OS === 'web' ? `${name}, system-ui, sans-serif` : name);

export const font = {
  display: family('Truculenta_800ExtraBold'),
  regular: family('FamiljenGrotesk_400Regular'),
  italic: family('FamiljenGrotesk_400Regular_Italic'),
  semibold: family('FamiljenGrotesk_600SemiBold'),
  semiboldItalic: family('FamiljenGrotesk_600SemiBold_Italic'),
  bold: family('FamiljenGrotesk_700Bold'),
};

/** `beside` puts the photo next to the words, `stack` gives every button its own line. */
export const useLayout = () => {
  const { width, height, fontScale } = useWindowDimensions();
  return { beside: width >= WIDE || width > height, stack: fontScale > 1.3, short: height < 760 };
};
