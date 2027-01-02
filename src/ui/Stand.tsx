import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { View, type ViewProps } from 'react-native';
import { Ground, useTheme } from './theme';

/** What a screen or a part of one stands on: one flat colour, which everything inside takes its own colours from. */
export function Stand({ colour, screen, ...rest }: ViewProps & { colour: string; screen?: boolean }) {
  return <Ground.Provider value={colour}><Flat screen={screen} {...rest} /></Ground.Provider>;
}

function Flat({ screen, style, ...rest }: ViewProps & { screen?: boolean }) {
  const theme = useTheme();
  const clock = theme.dark ? 'light' : 'dark';
  return (
    <>
      {screen ? <StatusBar style={clock} /> : null}
      {/* iPhone asks the screen itself and does not listen to StatusBar. */}
      {screen ? <Stack.Screen options={{ statusBarStyle: clock }} /> : null}
      <View style={[{ backgroundColor: theme.page }, style]} {...rest} />
    </>
  );
}
