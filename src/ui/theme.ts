import { useColorScheme, useWindowDimensions } from 'react-native';

const light = {
  page: '#F4F5F7',
  card: '#FFFFFF',
  ink: '#14171C',
  quiet: '#535B67',
  line: '#D3D8E0',
  edge: '#B4BCC9',
  accent: '#2342B8',
  onAccent: '#FFFFFF',
  tint: '#E2E8FC',
  warn: '#843F00',
  warnTint: '#FCEBD9',
};
const dark: typeof light = {
  page: '#13161B',
  card: '#1E222A',
  ink: '#ECEEF2',
  quiet: '#A9B1BE',
  line: '#3A414D',
  edge: '#4D5665',
  accent: '#B1C0FF',
  onAccent: '#0F1E5A',
  tint: '#28325C',
  warn: '#FFBE87',
  warnTint: '#43290F',
};
export const themes = { light, dark };
export type Theme = typeof light;

/** Photos sit on the same dark ground in both themes. */
export const mount = { ground: '#0E1013', ink: '#F2F3F5', scrim: 'rgba(14,16,19,0.72)' };

/** The cobalt of the icon and splash screen, the same in both themes. */
export const brand = { ground: '#2342B8', ink: '#FFFFFF' };

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const radius = { paper: 3, control: 12, card: 16, chip: 8 };
export const TOUCH = 48;
const WIDE = 840;

export const font = {
  regular: 'AtkinsonHyperlegibleNext_400Regular',
  italic: 'AtkinsonHyperlegibleNext_400Regular_Italic',
  semibold: 'AtkinsonHyperlegibleNext_600SemiBold',
  semiboldItalic: 'AtkinsonHyperlegibleNext_600SemiBold_Italic',
  bold: 'AtkinsonHyperlegibleNext_700Bold',
};

/** `beside` puts the photo next to the words, `stack` gives every button its own line. */
export const useLayout = () => {
  const { width, height, fontScale } = useWindowDimensions();
  return { beside: width >= WIDE || width > height, stack: fontScale > 1.3, short: height < 760 };
};

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
