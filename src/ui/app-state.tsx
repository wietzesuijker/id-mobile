import { NetworkStateType, useNetworkState } from 'expo-network';
import {
  createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createApi, type Api } from '../api/client';
import { apiToken, signIn, signOut } from '../api/session';
import type { Decision, Observation } from '../core/types';
import type { DecisionRecord, Store } from '../db/store';
import { photoFiles } from '../platform/photos';
import { fillPack, removePack } from '../sync/download';
import { sync, type SyncResult } from '../sync/sync';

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
  decide(observation: Observation, decision: Decision): Promise<void>;
  undo(): Promise<void>;
};

const Context = createContext<AppState | null>(null);

export const useApp = () => {
  const app = use(Context);
  if (!app) throw new Error('useApp outside AppProvider');
  return app;
};

/** Runs a store query, and again after every write. Pass a memoised query. */
export function useLive<T>(query: (store: Store) => Promise<T>): T | undefined {
  const { store } = useApp();
  const version = useSyncExternalStore(store.subscribe, store.version, store.version);
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let current = true;
    void query(store).then((v) => current && setValue(v));
    return () => {
      current = false;
    };
  }, [store, query, version]);
  return value;
}

export function AppProvider({ store, initialLogin, children }: {
  store: Store; initialLogin: string | null; children: ReactNode;
}) {
  const api = useMemo(() => createApi({ token: apiToken }), []);
  const network = useNetworkState();
  const online = network.isInternetReachable !== false && network.isConnected !== false;
  const [login, setLogin] = useState(initialLogin);
  const [filling, setFilling] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [lastSend, setLastSend] = useState<SyncResult | null>(null);
  const [last, setLast] = useState<LastDecision | null>(null);
  const active = useRef(new Set<string>());
  const sendLock = useRef(false);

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

  const onWifi = online && network.type !== NetworkStateType.CELLULAR;
  useEffect(() => {
    if (!onWifi) return;
    void store.packs().then((packs) =>
      packs.filter((p) => p.photosMissing > 0 || !p.namesReady).forEach((p) => void fill(p.id)),
    );
  }, [store, onWifi, fill]);

  const leave = async () => {
    await signOut();
    await store.saveSetting('login', '');
    setLogin(null);
  };

  const value: AppState = {
    store, api, online, login, filling, fill, sending, lastSend, last,
    async signIn() {
      if (!(await signIn())) return;
      const me = await api.me();
      await store.saveSetting('login', me.login);
      setLogin(me.login);
    },
    signOut: leave,
    remove: (packId) => removePack(store, photoFiles, packId),
    async send() {
      if (sendLock.current || !login) return;
      sendLock.current = true;
      setSending(true);
      try {
        const result = await sync(store, api, login);
        setLastSend(result);
        if (result.stopped === 'auth') await leave();
        setLast(null);
      } finally {
        sendLock.current = false;
        setSending(false);
      }
    },
    async decide(observation, decision) {
      const replaced = await store.decisionFor(observation.uuid);
      await store.decide(observation, decision);
      setLast({ uuid: observation.uuid, decision, replaced });
    },
    async undo() {
      if (last?.replaced) await store.restore(last.replaced);
      else if (last) await store.undo(last.uuid);
      setLast(null);
    },
  };
  return <Context value={value}>{children}</Context>;
}
