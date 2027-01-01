import { StatusBar } from 'expo-status-bar';
import { View, type ViewProps } from 'react-native';
import { Ground, useTheme } from './theme';

/** What a screen or a part of one stands on: one flat colour, which everything inside takes its own colours from. */
export function Stand({ colour, screen, ...rest }: ViewProps & { colour: string; screen?: boolean }) {
  return <Ground.Provider value={colour}><Flat screen={screen} {...rest} /></Ground.Provider>;
}

function Flat({ screen, style, ...rest }: ViewProps & { screen?: boolean }) {
  const theme = useTheme();
  return (
    <>
      {screen ? <StatusBar style={theme.dark ? 'light' : 'dark'} /> : null}
      <View style={[{ backgroundColor: theme.page }, style]} {...rest} />
    </>
  );
}
