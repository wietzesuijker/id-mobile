import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { credit } from '../core/photo';
import type { Observation } from '../core/types';
import { ChevronRight } from './icons';
import { placeAndDateSentence } from './ObservationView';
import { IconButton, T } from './primitives';
import { useGround, usePictures } from './questions';
import { SheetHeader } from './SheetHeader';
import { Stand } from './Stand';
import { space, useLayout } from './theme';
import { WholePhoto } from './WholePhoto';

/** A sheet about one record: its photo stays at the top, or at the side, on a ground of its colour. */
export function RecordStand({ observation: o, title, right, small, children }: {
  observation: Observation; title: string; right?: ReactNode;
  /** A keyboard takes half of the screen, so the photo gives up some of its height. */
  small?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { beside, short, stack } = useLayout();
  const picture = usePictures();
  const [at, setAt] = useState(0);
  const photo = o.photos[at];
  const source = photo && picture?.(photo, 'large');
  const ground = useGround(photo, source, o.taxon);
  const tight = small && !beside;
  const share = beside ? (short ? 0.6 : 0.76) : tight || stack ? (short ? 0.16 : 0.2) : short ? 0.28 : 0.36;
  return (
    <Stand
      colour={ground} screen
      style={[styles.fill, beside && styles.beside, { paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      <SheetHeader title={title} right={right} />
      <View style={beside && styles.fill}>
        {source ? (
          <View testID="look">
            <WholePhoto
              picture={source} share={share} label="Photo of the record, open it large"
              onPress={() => router.push({ pathname: '/photos/[uuid]', params: { uuid: o.uuid, at: photo.id } })}
            />
          </View>
        ) : null}
        {tight ? null : (
          <View style={[styles.under, stack && styles.stacked]}>
            <T as="small" tone="quiet" style={[styles.credit, !stack && styles.fill]}>
              {placeAndDateSentence(o)} {photo ? credit(photo) : 'The photos of this record are no longer on iNaturalist.'}
            </T>
            {o.photos.length > 1 ? (
              <View style={styles.turn}>
                <T as="small">{at + 1} of {o.photos.length}</T>
                <IconButton icon={ChevronRight} label="Next photo" onPress={() => setAt((at + 1) % o.photos.length)} />
              </View>
            ) : null}
          </View>
        )}
      </View>
      <View style={styles.fill}>{children}</View>
    </Stand>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flexDirection: 'row', gap: space.l },
  under: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  credit: { paddingVertical: space.s },
  turn: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
