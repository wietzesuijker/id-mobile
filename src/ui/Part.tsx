import { StyleSheet, View, type ViewProps } from 'react-native';
import { Chip, T } from './primitives';
import { space } from './theme';

export const Part = (props: ViewProps) => <View style={styles.part} {...props} />;

export function Choice<V extends string>({ title, options, chosen, onChoose }: {
  title: string; options: { value: V; label: string; text?: string | null }[]; chosen: string | null; onChoose: (value: V) => void;
}) {
  const text = options.find((o) => o.value === chosen)?.text;
  return (
    <View style={styles.choice}>
      <T as="heading">{title}</T>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {options.map((o) => <Chip key={o.value} label={o.label} selected={o.value === chosen} onPress={() => onChoose(o.value)} />)}
      </View>
      {text ? <T as="small" tone="quiet" dir="auto" accessibilityLiveRegion="polite">{text}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { gap: space.s, paddingBottom: space.m },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  part: { gap: space.m, paddingBottom: space.xl },
});
