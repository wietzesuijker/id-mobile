import { randomUUID } from 'expo-crypto';
import type { PackFilter, PackKind } from '../core/filter';
import { topUp } from '../sync/download';
import { text } from '../text';
import { useApp } from './app-state';

/** Starts a feed on this phone. Resolves to its id once it holds a first record, or to null when there is none. */
export function useBegin() {
  const { store, api, login, fill } = useApp();
  return async (name: string, filter: PackFilter, kind: PackKind): Promise<string | null> => {
    const id = randomUUID();
    const label = filter.near ? text.begin.nearMe(name) : [name, filter.place?.label].filter(Boolean).join(', ');
    await store.addPack({ id, label, filter, blind: true, kind });
    // An empty feed is not worth keeping, whether nothing was found or nothing could be asked.
    const found = await topUp(store, api, id, login !== null).finally(async () => {
      if ((await store.observations(id)).length === 0) await store.removePack(id);
    });
    if (found === 0) return null;
    void fill(id);
    return id;
  };
}
