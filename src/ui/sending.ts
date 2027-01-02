import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Api } from '../api/client';
import type { Store } from '../db/store';
import { CAN_STILL_LAND_MS, sendUnderWay, sync, type SyncResult } from '../sync/sync';

/** After a try that failed, the next one waits this long, and twice as long each time after. */
export const RETRY_MS = 60_000;
export const RETRY_MAX_MS = 30 * 60_000;

/**
 * Sends names, when Send is pressed and by itself. By itself it takes only the names that may go without a press,
 * once the person can no longer undo them: when one is released, and when the app or the network comes back.
 * `leave` signs that account out, if it still is the one signed in. `ended` hears the end of every run. Pass both memoised.
 */
export function useSending({ store, api, login, online, leave, ended }: {
  store: Store; api: Api; login: string | null; online: boolean; leave: (login: string) => Promise<boolean>; ended: () => void;
}) {
  const [running, setRunning] = useState(() => sendUnderWay() !== null);
  const [pressed, setPressed] = useState(false);
  const [lastSend, setLastSend] = useState<SyncResult | null>(null);
  const [landed, setLanded] = useState(0);
  const undoable = useRef(new Set<string>());
  const go = useRef(() => {});

  const follow = useCallback(async (send: Promise<SyncResult> | null, whose: string | null, show: boolean) => {
    try {
      const result = await send;
      if (!result) return null;
      const left = result.stopped === 'auth' && whose !== null && (await leave(whose));
      if (show || left) setLastSend(result);
      if (result.sent > 0) setLanded((n) => n + 1);
      return result;
    } finally {
      ended();
    }
  }, [leave, ended]);

  // Android can rebuild the screens in the middle of a send.
  const [atFirst] = useState(login);
  useEffect(() => {
    void follow(sendUnderWay(), atFirst, true).finally(() => setRunning(false));
  }, [follow, atFirst]);

  useEffect(() => {
    if (!online || !login) return;
    let over = false;
    let busy = false;
    let more = false;
    let failed = false;
    let wait = RETRY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onlyAsked = async () => (await store.setting('sending')) === 'asked';
    const may = async (uuid: string) => !(await onlyAsked()) && !over && !undoable.current.has(uuid);
    const run = async () => {
      // Names released during a run go together in one more run after it.
      if (busy) return void (more = true);
      busy = true;
      clearTimeout(timer);
      try {
        let result: SyncResult | null;
        do {
          await sendUnderWay();
          more = false;
          if ((await onlyAsked()) || over) return;
          setRunning(true);
          result = await follow(sync(store, api, login, { may }), login, false).finally(() => setRunning(false));
        } while (more && !over && result?.stopped === null);
        if (over || !result) return;
        failed = result.stopped !== null;
        if (!failed) wait = RETRY_MS;
        // A held name waits for the person. One that may still arrive is looked at again once it no longer can.
        if (failed || result.unsure > 0) timer = setTimeout(() => void run(), failed ? wait : CAN_STILL_LAND_MS);
        if (failed) wait = Math.min(wait * 2, RETRY_MAX_MS);
      } finally {
        busy = false;
      }
    };
    // What failed before is not tried again after every name.
    go.current = () => { if (!failed) void run(); };
    void run();
    const front = AppState.addEventListener('change', (state) => { if (state === 'active') void run(); });
    return () => {
      over = true;
      go.current = () => {};
      clearTimeout(timer);
      front.remove();
    };
  }, [store, api, login, online, follow]);

  return {
    /** Whether any send is running, and whether it is one they pressed for. */
    sending: running || pressed,
    pressed,
    lastSend,
    /** Goes up each time a run has sent something. */
    landed,
    async send() {
      if (!login) return;
      setPressed(true);
      await follow(sync(store, api, login), login, true).finally(() => setPressed(false));
    },
    /** Call it before a name is saved, so that a run under way leaves it alone. What it returns takes that back. */
    keep: useCallback((uuid: string) => {
      const before = undoable.current.has(uuid);
      undoable.current.add(uuid);
      return () => { if (!before) undoable.current.delete(uuid); };
    }, []),
    /** Lets go of the name that could be undone until now. `uuid` is the one that now can. */
    release: useCallback((uuid: string | null = null) => {
      undoable.current = new Set(uuid === null ? [] : [uuid]);
      go.current();
    }, []),
  };
}
