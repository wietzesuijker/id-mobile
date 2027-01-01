import { NetworkStateType, useNetworkState } from 'expo-network';
import {
  createContext, use, useCallback, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { createApi, type Api } from '../api/client';
import { apiToken, signIn, signOut } from '../api/session';
import type { Decision, Observation, Taxon } from '../core/types';
import type { DecisionRecord, Store } from '../db/store';
import { photoFiles } from '../platform/photos';
import { fillPack, removePack, runsLow, wantsFill } from '../sync/download';
import { readResults } from '../sync/results';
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
  /** Fetches what a feed lacks. The app does so by itself when a feed runs low, this is for a new feed or a retry. */
  fill(packId: string): Promise<void>;
  remove(packId: string): Promise<void>;
  /** Removes every feed and its photos. Names still to send, practice answers and what became of the sent names stay. */
  clear(): Promise<void>;
  sending: boolean;
  lastSend: SyncResult | null;
  send(): Promise<void>;
  /** Asks what became of the sent names, except those read in the last hour. The app does so by itself when it opens and after a send. */
  readResults(): Promise<void>;
  last: LastDecision | null;
  /** The latest decision or undo, if it was not taken. */
  refused: { uuid: string; why: keyof typeof REFUSED } | null;
  /** False when it was not taken, with the reason in `refused`. */
  decide(observation: Observation, decision: Decision): Promise<boolean>;
  undo(): Promise<void>;
  /** A practice answer: the pick, or null for "show me", out of so many choices. Null when the record has no name to find. */
  practise(observation: Observation, pick: Taxon | null, choices: number): Promise<{ matched: boolean; species: Taxon } | null>;
  /** Takes back any decision that is not sent. */
  drop(uuid: string): Promise<boolean>;
};

/** After a fill that failed, the next try waits this long, and twice as long each time after. */
const RETRY_MS = 60_000;
const RETRY_MAX_MS = 30 * 60_000;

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
  const [failed, setFailed] = useState<Error>();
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
    const live = () => void run().catch((e: unknown) => {
      running = false;
      if (current) setFailed(e instanceof Error ? e : new Error(String(e)));
    });
    live();
    const stop = store.subscribe(live);
    return () => {
      current = false;
      stop();
    };
  }, [store, query]);
  if (failed) throw failed;
  return value;
}

/** The latest sent names and what became of them, in the order to show them in. Undefined until loaded. */
export const useSentNames = () => useLive(sentNames);
const sentNames = (store: Store) => store.sentNames();
/** How many results changed since `store.resultsSeen()` was last called. */
export const useUnseenResults = () => useLive(unseenResults) ?? 0;
const unseenResults = (store: Store) => store.unseenResults();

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
  const missed = useRef(new Set<string>());
  const retry = useRef({ timer: null as ReturnType<typeof setTimeout> | null, wait: RETRY_MS });
  const top = useRef((_onlyLow?: boolean, _only?: string) => {});
  const signedIn = login !== null;
  // A browser only says it is online, and that may be over mobile data.
  const cellular = network.type === NetworkStateType.CELLULAR;

  const fill = useCallback(async (packId: string) => {
    if (active.current.has(packId)) {
      missed.current.add(packId);
      return;
    }
    active.current.add(packId);
    setFilling(new Set(active.current));
    try {
      await fillPack(store, api, photoFiles, packId, { signedIn, cellular });
      retry.current.wait = RETRY_MS;
    } catch {
      // What is missing is recorded in the store. iNaturalist may be busy, so the next try waits, and longer each time.
      const again = retry.current;
      if (again.timer) clearTimeout(again.timer);
      again.timer = setTimeout(() => { again.timer = null; top.current(); }, again.wait);
      again.wait = Math.min(again.wait * 2, RETRY_MAX_MS);
      missed.current.delete(packId);
    } finally {
      active.current.delete(packId);
      setFilling(new Set(active.current));
    }
    if (missed.current.delete(packId)) top.current(false, packId);
  }, [store, api, signedIn, cellular]);

  // Only a decision, the network coming back or a retry starts a fill, never the end of one. So a feed that
  // is exhausted or keeps failing cannot go round in circles. Those that come during a fill start one more after it.
  // A decision only brings more records, and not while a retry is waiting: what failed before is not tried again
  // after every tap.
  useEffect(() => {
    top.current = (onlyLow = false, only) => {
      if (!online || (onlyLow && retry.current.timer)) return;
      void store.packs(only).then((packs) => packs.filter(onlyLow ? runsLow : wantsFill).forEach((p) => void fill(p.id)));
    };
    top.current();
    const again = retry.current;
    return () => {
      if (again.timer) clearTimeout(again.timer);
      again.timer = null;
    };
  }, [store, online, fill]);

  const leave = useCallback(async () => {
    await signOut();
    setLogin(null);
  }, []);

  const follow = useCallback(async (send: Promise<SyncResult> | null) => {
    try {
      const result = await send;
      if (!result) return;
      setLastSend(result);
      if (result.stopped === 'auth') await leave();
    } finally {
      setSending(false);
      setRefused(null);
    }
  }, [leave]);

  // Android can rebuild the screens in the middle of a send.
  useEffect(() => {
    void follow(sendUnderWay());
  }, [follow]);

  const look = useCallback(async () => {
    // The last results stay when iNaturalist cannot answer, and the next time reads on.
    if (online && login) await readResults(store, api, login).catch(() => {});
  }, [store, api, online, login]);
  useEffect(() => {
    void look();
  }, [look, lastSend]);

  const take = async (uuid: string, write: () => Promise<boolean>) => {
    const why = await write().then((done) => (done ? null : 'sending'), () => 'unsaved' as const);
    setRefused(why && { uuid, why });
    return why === null;
  };

  const value: AppState = {
    store, api, online, login, filling, fill, sending, lastSend, last, refused,
    async signIn() {
      const login = await signIn();
      if (login) setLogin(login);
    },
    signOut: leave,
    readResults: look,
    remove: (packId) => removePack(store, photoFiles, packId),
    clear: () => removePack(store, photoFiles, null),
    async practise(observation, pick, choices) {
      const answer = await store.practise(observation, pick, choices);
      top.current(true);
      return answer;
    },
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
      if (taken) top.current(true);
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
