import type { LucideIcon } from './icons';
import type { ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps, type TextProps, type ViewProps,
} from 'react-native';
import { font, radius, space, TOUCH, useLayout, useTheme } from './theme';

/** For letters that the app's fonts lack, such as Cyrillic: a browser would show those in a thin font. */
const HEAVY = Platform.OS === 'web' ? { fontWeight: '700' } as const : null;

const TYPE = {
  display: { ...HEAVY, fontFamily: font.display, fontSize: 46, lineHeight: 44 },
  title: { ...HEAVY, fontFamily: font.display, fontSize: 32, lineHeight: 33 },
  heading: { ...HEAVY, fontFamily: font.display, fontSize: 23, lineHeight: 26 },
  body: { fontFamily: font.regular, fontSize: 17, lineHeight: 24 },
  strong: { ...HEAVY, fontFamily: font.semibold, fontSize: 17, lineHeight: 22 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 19 },
} as const;

export function T({ as = 'body', tone = 'ink', dir = 'ltr', style, children, ...rest }: TextProps & {
  as?: keyof typeof TYPE; tone?: 'ink' | 'quiet' | 'warn' | 'onAccent';
  /** The app's own text runs left to right, and a browser would turn a line around that starts with a Hebrew name. 'auto' is for what people wrote. */
  dir?: 'ltr' | 'auto';
}) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole={as === 'display' || as === 'title' || as === 'heading' ? 'header' : undefined}
      {...{ dir }}
      style={[TYPE[as], { color: theme[tone] }, style]}
      {...rest}
    >
      {/* On an iPhone, Safari reads each part of "{1} of {50}" as a text of its own. */}
      {Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number') ? children.join('') : children}
    </Text>
  );
}

type ButtonProps = {
  label: string;
  onPress: (tap: { timeStamp: number }) => void;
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
      style={({ pressed }) => [
        styles.button, { backgroundColor: back, opacity: disabled ? 0.45 : 1 },
        pressed && (kind === 'filled' ? styles.pressed : { backgroundColor: theme.press }),
        grow && styles.grow,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : Icon ? <Icon size={20} color={ink} /> : null}
      <T as="strong" style={[styles.label, { color: ink }]}>{label}</T>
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
        backgroundColor: selected ? theme.accent : pressed ? theme.press : theme.tint,
      }]}
    >
      <T as={selected ? 'strong' : 'body'} tone={selected ? 'onAccent' : 'ink'}>{label}</T>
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
    minHeight: 52, borderRadius: radius, paddingHorizontal: space.l, paddingVertical: space.m,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, overflow: 'hidden',
  },
  pressed: { opacity: 0.85 },
  // On the web a label is as wide as its longest word unless told otherwise, and a login is one word.
  label: { flexShrink: 1, minWidth: 0, textAlign: 'center' },
  grow: { flexGrow: 1, flexShrink: 1 },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: TOUCH, maxWidth: '100%', borderRadius: radius, paddingHorizontal: space.l, paddingVertical: space.s, justifyContent: 'center',
  },
  input: {
    minHeight: TOUCH, borderRadius: radius, borderWidth: 1, paddingHorizontal: space.m,
    fontFamily: font.regular, fontSize: 17,
  },
  main: { minHeight: 52, fontSize: 18 },
  card: { borderRadius: radius, padding: space.l, gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  stack: { gap: space.s },
  empty: { gap: space.m, paddingVertical: space.xxl, alignItems: 'flex-start' },
});
