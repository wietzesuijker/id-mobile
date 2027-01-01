import { NetworkStateType, useNetworkState } from 'expo-network';
import {
  createContext, use, useCallback, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { createApi, type Api } from '../api/client';
import { apiToken, signIn, signOut } from '../api/session';
import type { Decision, Observation } from '../core/types';
import type { DecisionRecord, Store } from '../db/store';
import { photoFiles } from '../platform/photos';
import { fillPack, removePack } from '../sync/download';
import { sendUnderWay, sync, type SyncResult } from '../sync/sync';
import type { REFUSED } from './words';

type LastDecision = { uuid: string; decision: Decision; replaced: DecisionRecord | null };

export type AppState = {
  store: Store;
  api: Api;
  online: boolean;
  login: string | null;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  filling: ReadonlySet<string>;
  fill(packId: string): Promise<void>;
  remove(packId: string): Promise<void>;
  sending: boolean;
  lastSend: SyncResult | null;
  send(): Promise<void>;
  last: LastDecision | null;
  /** The latest decision or undo, if it was not taken. */
  refused: { uuid: string; why: keyof typeof REFUSED } | null;
  /** False when it was not taken, with the reason in `refused`. */
  decide(observation: Observation, decision: Decision): Promise<boolean>;
  undo(): Promise<void>;
  /** Takes back any decision that is not sent. */
  drop(uuid: string): Promise<boolean>;
};

const Context = createContext<AppState | null>(null);

export const useApp = () => {
  const app = use(Context);
  if (!app) throw new Error('useApp outside AppProvider');
  return app;
};

/**
 * Runs a store query, and again after writes. Pass a memoised query.
 * Writes that land during a run share the next one, so a download full of them cannot hold results back.
 */
export function useLive<T>(query: (store: Store) => Promise<T>): T | undefined {
  const { store } = useApp();
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let current = true;
    let running = false;
    let stale = false;
    const run = async () => {
      stale = true;
      if (running) return;
      running = true;
      while (stale && current) {
        stale = false;
        const next = await query(store);
        if (current) setValue(next);
      }
      running = false;
    };
    void run();
    const stop = store.subscribe(() => void run());
    return () => {
      current = false;
      stop();
    };
  }, [store, query]);
  return value;
}

export function AppProvider({ store, initialLogin, children }: {
  store: Store; initialLogin: string | null; children: ReactNode;
}) {
  const api = useMemo(() => createApi({ token: apiToken }), []);
  const network = useNetworkState();
  // Android calls the internet unreachable when its own check is blocked, which says nothing about iNaturalist.
  const online = network.isConnected !== false;
  const [login, setLogin] = useState(initialLogin);
  const [filling, setFilling] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(() => sendUnderWay() !== null);
  const [lastSend, setLastSend] = useState<SyncResult | null>(null);
  const [last, setLast] = useState<LastDecision | null>(null);
  const [refused, setRefused] = useState<AppState['refused']>(null);
  const active = useRef(new Set<string>());

  const fill = useCallback(async (packId: string) => {
    if (active.current.has(packId)) return;
    active.current.add(packId);
    setFilling(new Set(active.current));
    try {
      await fillPack(store, api, photoFiles, packId);
    } catch {
      // What is missing is recorded in the store, and the pack shows it with a way to resume.
    } finally {
      active.current.delete(packId);
      setFilling(new Set(active.current));
    }
  }, [store, api]);

  // A browser only says it is online, and that may be over mobile data.
  const onWifi = online && (network.type === NetworkStateType.WIFI || network.type === NetworkStateType.ETHERNET);
  useEffect(() => {
    if (!onWifi) return;
    void store.packs().then((packs) =>
      packs.filter((p) => p.photosMissing > 0 || !p.namesReady).forEach((p) => void fill(p.id)),
    );
  }, [store, onWifi, fill]);

  const leave = useCallback(async () => {
    await signOut();
    await store.saveSetting('login', '');
    setLogin(null);
  }, [store]);

  const follow = useCallback(async (send: Promise<SyncResult>) => {
    try {
      const result = await send;
      setLastSend(result);
      if (result.stopped === 'auth') await leave();
    } finally {
      setSending(false);
      setRefused(null);
    }
  }, [leave]);

  // Android can rebuild the screens in the middle of a send.
  useEffect(() => {
    const send = sendUnderWay();
    if (send) void follow(send);
  }, [follow]);

  const take = async (uuid: string, write: () => Promise<boolean>) => {
    const why = await write().then((done) => (done ? null : 'sending'), () => 'unsaved' as const);
    setRefused(why && { uuid, why });
    return why === null;
  };

  const value: AppState = {
    store, api, online, login, filling, fill, sending, lastSend, last, refused,
    async signIn() {
      if (!(await signIn())) return;
      // Until iNaturalist says who this is, nothing may be sent under the previous name.
      await store.saveSetting('login', '');
      setLogin(null);
      try {
        const me = await api.me();
        await store.saveSetting('login', me.login);
        setLogin(me.login);
      } catch (e) {
        await leave();
        throw e;
      }
    },
    signOut: leave,
    remove: (packId) => removePack(store, photoFiles, packId),
    async send() {
      if (!login) return;
      setSending(true);
      await follow(sync(store, api, login));
    },
    async decide(observation, decision) {
      let replaced: DecisionRecord | null = null;
      const taken = await take(observation.uuid, async () => {
        replaced = await store.decisionFor(observation.uuid);
        return store.decide(observation, decision);
      });
      if (taken) setLast({ uuid: observation.uuid, decision, replaced });
      return taken;
    },
    async undo() {
      if (!last) return;
      const { uuid, replaced } = last;
      if (await take(uuid, () => (replaced ? store.restore(replaced) : store.undo(uuid)))) setLast(null);
    },
    async drop(uuid) {
      const taken = await take(uuid, async () =>
        (await store.undo(uuid)) || (await store.decisionFor(uuid)) === null);
      if (taken && last?.uuid === uuid) setLast(null);
      return taken;
    },
  };
  return <Context value={value}>{children}</Context>;
}
