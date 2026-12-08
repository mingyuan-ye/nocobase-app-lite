import { useCallback, useEffect, useRef, useState } from 'react';
import { appUpdate } from '../config/app-update.js';

type UpdateState =
  | { readonly kind: 'current' }
  | { readonly kind: 'unavailable' }
  | {
      readonly kind: 'update';
      readonly version: string;
      readonly deadline: number;
    };

const current: UpdateState = { kind: 'current' };

export function useAppUpdate(
  currentVersion: string | undefined,
  endpoint: string,
  refresh: () => void,
) {
  const [state, setState] = useState<UpdateState>(current);
  const [seconds, setSeconds] = useState(appUpdate.countdownSeconds);

  const confirmRefresh = useRef<(() => Promise<void>) | undefined>(undefined);
  const requestRefresh = useCallback(() => {
    void confirmRefresh.current?.();
  }, []);

  useEffect(() => {
    if (!currentVersion) return;
    const lifecycle = new AbortController();
    let pending: Promise<boolean> | undefined;
    let refreshing = false;
    const checkVersion = async (): Promise<boolean> => {
      const request = new AbortController();
      const cancel = () => request.abort();
      lifecycle.signal.addEventListener('abort', cancel, { once: true });
      const timeout = window.setTimeout(cancel, appUpdate.requestTimeoutMs);
      try {
        const response = await fetch(endpoint, {
          cache: 'no-store',
          credentials: 'omit',
          signal: request.signal,
        });
        if (!response.ok) throw new Error('Version check failed');
        const body = (await response.json()) as { data?: unknown } | null;
        const version = body?.data;
        if (version !== null && typeof version !== 'string') {
          throw new Error('Invalid version response');
        }
        if (lifecycle.signal.aborted) return false;
        if (!version?.trim() || version === currentVersion) {
          setState(current);
          return false;
        }
        const deadline = Date.now() + appUpdate.countdownSeconds * 1000;
        setState((previous) =>
          previous.kind === 'update' && previous.version === version
            ? previous
            : { kind: 'update', version, deadline },
        );
        return true;
      } catch {
        if (!lifecycle.signal.aborted) setState({ kind: 'unavailable' });
        return false;
      } finally {
        window.clearTimeout(timeout);
        lifecycle.signal.removeEventListener('abort', cancel);
      }
    };
    const check = () =>
      (pending ??= checkVersion().finally(() => {
        pending = undefined;
      }));
    confirmRefresh.current = async () => {
      if (refreshing) return;
      refreshing = true;
      // A release can go offline again before the countdown or button initiates navigation.
      if ((await check()) && !lifecycle.signal.aborted) {
        refresh();
      } else {
        refreshing = false;
      }
    };
    const onFocus = () => void check();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const poll = window.setInterval(onFocus, appUpdate.pollIntervalMs);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      confirmRefresh.current = undefined;
      lifecycle.abort();
      window.clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentVersion, endpoint, refresh]);

  useEffect(() => {
    if (state.kind !== 'update') return;
    // Measure elapsed wall time so a background tab does not extend the countdown.
    const tick = () =>
      setSeconds(Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    const reload = window.setTimeout(
      requestRefresh,
      Math.max(0, state.deadline - Date.now()),
    );
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(reload);
    };
  }, [requestRefresh, state]);

  return { state, seconds, requestRefresh };
}
