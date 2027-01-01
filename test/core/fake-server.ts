import type { Api } from '../../src/api/client';
import type { Decision, Observation } from '../../src/core/types';
import { germanica, identification, insects, vespidae, vespula } from './fixtures';

/** Behaves like iNaturalist for the calls the app makes, and can fail on cue. */
export function fakeServer(observations: Observation[]) {
  const records = new Map(observations.map((o) => [o.uuid, o]));
  const reviewed: string[] = [];
  const unreadable = new Set<number>();
  let onRead: (() => void) | null = null;
  let onSend: ((uuid: string, land: () => void) => void) | null = null;
  const api = {
    pack: async () => [...records.values()],
    observations: async (ids: number[]) => {
      onRead?.();
      return new Map([...records.values()].filter((o) => ids.includes(o.id)).map((o) => [o.id, unreadable.has(o.id) ? 'unreadable' : o]));
    },
    checklist: async () => [{ taxon: germanica, count: 9, photo: { id: 77, template: 'https://photos.test/77/{size}.jpg', attribution: '(c) ann' } }],
    taxa: async (ids: number[]) => [insects, vespidae, vespula].filter((t) => ids.includes(t.id)),
    send: async (uuid: string, decision: Decision, onPost?: () => void) => {
      onPost?.();
      const land = () => {
        if (decision.kind === 'pass') return void reviewed.push(uuid);
        const o = records.get(uuid)!;
        const mine = identification('me', decision.taxon);
        records.set(uuid, { ...o, identifications: [
          ...o.identifications.map((i) => i.login === 'me' ? { ...i, current: false } : i), mine] });
        return { uuid: mine.uuid, asSent: true };
      };
      if (onSend) return void onSend(uuid, land);
      return land();
    },
  } as unknown as Api;
  return {
    api, records, reviewed, unreadable,
    whenRead: (f: typeof onRead) => (onRead = f),
    failWith: (f: typeof onSend) => (onSend = f),
    mine: () => [...records.values()].flatMap((o) => o.identifications).filter((i) => i.login === 'me').length,
  };
}
