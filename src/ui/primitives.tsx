import type { LucideIcon } from './icons';
import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps, type TextProps, type ViewProps,
} from 'react-native';
import { font, radius, space, TOUCH, useLayout, useTheme, type Theme } from './theme';

const TYPE = {
  display: { fontFamily: font.bold, fontSize: 32, lineHeight: 38 },
  title: { fontFamily: font.bold, fontSize: 24, lineHeight: 30 },
  heading: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
} as const;

export function T({ as = 'body', tone = 'ink', style, ...rest }: TextProps & {
  as?: keyof typeof TYPE; tone?: keyof Theme;
}) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole={as === 'title' || as === 'heading' ? 'header' : undefined}
      style={[TYPE[as], { color: theme[tone] }, style]}
      {...rest}
    />
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'filled' | 'tonal' | 'plain';
  icon?: LucideIcon;
  hint?: string;
  accessibilityLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  grow?: boolean;
  testID?: string;
};

export function Button({
  label, onPress, kind = 'filled', icon: Icon, hint, accessibilityLabel, busy, disabled, grow, testID,
}: ButtonProps) {
  const theme = useTheme();
  const off = disabled || busy;
  const back = { filled: theme.accent, tonal: theme.tint, plain: 'transparent' }[kind];
  const ink = kind === 'filled' ? theme.onAccent : kind === 'tonal' ? theme.ink : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={hint}
      aria-disabled={off} aria-busy={busy}
      disabled={off}
      onPress={onPress}
      testID={testID}
      android_ripple={{ color: theme.line }}
      style={({ pressed }) => [
        styles.button, { backgroundColor: back, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        grow && styles.grow,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : Icon ? <Icon size={20} color={ink} /> : null}
      <Text style={[TYPE.strong, styles.label, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon: Icon, label, onPress, color, disabled, testID }: {
  icon: LucideIcon; label: string; onPress: () => void; color?: string; disabled?: boolean; testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} aria-disabled={disabled}
      disabled={disabled} onPress={onPress} testID={testID}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.45 : pressed ? 0.6 : 1 }]}
    >
      <Icon size={24} color={color ?? theme.ink} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, role = 'radio' }: {
  label: string; selected: boolean; onPress: () => void; role?: 'radio' | 'button';
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role} aria-checked={role === 'radio' ? selected : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, {
        backgroundColor: selected ? theme.accent : theme.card,
        borderColor: selected ? theme.accent : theme.quiet,
        opacity: pressed ? 0.8 : 1,
      }]}
    >
      <Text style={[selected ? TYPE.strong : TYPE.body, { color: selected ? theme.onAccent : theme.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** `main` marks the one field a screen is about. */
export function Input({ main, style, ...rest }: TextInputProps & { main?: boolean }) {
  const theme = useTheme();
  return (
    <TextInput
      cursorColor={theme.accent} selectionColor={theme.accent} selectionHandleColor={theme.accent}
      placeholderTextColor={theme.quiet}
      style={[
        styles.input, { color: theme.ink, borderColor: main ? theme.accent : theme.quiet, backgroundColor: theme.card },
        main && styles.main, style,
      ]}
      {...rest}
    />
  );
}

export function Card({ tone = 'card', style, ...rest }: ViewProps & { tone?: 'card' | 'tint' | 'warnTint' }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme[tone] }, style]} {...rest} />;
}

export const Row = ({ style, ...rest }: ViewProps) => <View style={[styles.row, style]} {...rest} />;

/** Buttons side by side, or one per line when large text leaves no room for that. */
export function Actions(props: ViewProps) {
  return useLayout().stack ? <View style={styles.stack} {...props} /> : <Row {...props} />;
}

export function Empty({ title, children, action, alert }: {
  title: string; children: ReactNode; action?: ReactNode; alert?: boolean;
}) {
  return (
    <View style={styles.empty}>
      <View {...(alert ? { accessibilityRole: 'alert', accessibilityLiveRegion: 'assertive' } : null)}>
        <T as="title">{title}</T>
      </View>
      <T tone="quiet">{children}</T>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH, borderRadius: radius.control, paddingHorizontal: space.m, paddingVertical: space.m,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, overflow: 'hidden',
  },
  label: { flexShrink: 1, textAlign: 'center' },
  grow: { flexGrow: 1, flexShrink: 1 },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: TOUCH, borderRadius: radius.chip, borderWidth: 1, paddingHorizontal: space.l, justifyContent: 'center',
  },
  input: {
    minHeight: TOUCH, borderRadius: radius.control, borderWidth: 1, paddingHorizontal: space.m,
    fontFamily: font.regular, fontSize: 16,
  },
  main: { minHeight: 52, fontSize: 18 },
  card: { borderRadius: radius.card, padding: space.l, gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  stack: { gap: space.s },
  empty: { gap: space.m, paddingVertical: space.xxl, alignItems: 'flex-start' },
});
