import { Stack, useRouter } from 'expo-router';
import { useContext, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { text } from '../text';
import { X } from './icons';
import { IconButton } from './primitives';
import { Ground, useTheme } from './theme';

/** The header of a sheet, on the same ground as the sheet. Goes inside its `Stand`. */
export function SheetHeader({ title, right }: { title: string; right?: ReactNode }) {
  const theme = useTheme();
  const ground = useContext(Ground);
  const router = useRouter();
  return (
    <Stack.Screen
      options={{
        title,
        headerStyle: { backgroundColor: theme.page },
        headerTintColor: theme.ink,
        contentStyle: { backgroundColor: theme.page },
        headerRight: right ? () => <Ground.Provider value={ground}>{right}</Ground.Provider> : undefined,
        ...(Platform.OS === 'ios' && {
          headerLeft: () => <IconButton icon={X} label={text.close} testID="close" color={theme.ink} onPress={() => router.back()} />,
        }),
      }}
    />
  );
}
