import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Store } from '../db/store';
import { ahead, slowNow } from '../sync/ahead';

/** Only some browsers know that someone wants to save data. */
const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** The setting, and how many records ahead to save photos for at any moment, also during a download. */
export function usePhotosAhead(store: Store, cellular: boolean) {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    const read = () => void store.setting('ahead').then(setChosen, () => {});
    read();
    return store.subscribe(read);
  }, [store]);
  const now = useRef({ chosen, cellular });
  useLayoutEffect(() => { now.current = { chosen, cellular }; }, [chosen, cellular]);
  const photosAhead = useCallback(() => ahead({ ...now.current, saveData: savesData(), slow: slowNow() }), []);
  return { chosen, photosAhead };
}
