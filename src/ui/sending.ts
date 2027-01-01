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
 * `leave` signs out and `ended` hears the end of every run. Pass both memoised.
 */
export function useSending({ store, api, login, online, leave, ended }: {
  store: Store; api: Api; login: string | null; online: boolean; leave: () => Promise<void>; ended: () => void;
}) {
  const [running, setRunning] = useState(() => sendUnderWay() !== null);
  const [pressed, setPressed] = useState(false);
  const [lastSend, setLastSend] = useState<SyncResult | null>(null);
  const [landed, setLanded] = useState(0);
  const undoable = useRef<string | null>(null);
  const go = useRef(() => {});

  const follow = useCallback(async (send: Promise<SyncResult> | null, show: boolean) => {
    try {
      const result = await send;
      if (!result) return null;
      if (show || result.stopped === 'auth') setLastSend(result);
      if (result.sent > 0) setLanded((n) => n + 1);
      if (result.stopped === 'auth') await leave();
      return result;
    } finally {
      ended();
    }
  }, [leave, ended]);

  // Android can rebuild the screens in the middle of a send.
  useEffect(() => {
    void follow(sendUnderWay(), true).finally(() => setRunning(false));
  }, [follow]);

  useEffect(() => {
    if (!online || !login) return;
    let over = false;
    let busy = false;
    let more = false;
    let failed = false;
    let wait = RETRY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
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
          if ((await store.setting('sending')) === 'asked' || over) return;
          setRunning(true);
          result = await follow(sync(store, api, login, { except: undoable.current }), false).finally(() => setRunning(false));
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
      await follow(sync(store, api, login), true).finally(() => setPressed(false));
    },
    /** Lets go of the name that could be undone until now. `uuid` is the one that now can. */
    release: useCallback((uuid: string | null = null) => {
      undoable.current = uuid;
      go.current();
    }, []),
  };
}
