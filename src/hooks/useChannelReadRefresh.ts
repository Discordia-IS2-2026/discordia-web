import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, messagesApi } from '@discordia/core';

/** Recheck only the open channel on foreground/retry; this does NOT establish SEND_MESSAGES. */
export function useChannelReadRefresh(
  channelId: string,
  onForbidden: () => void,
  refreshSnapshot?: (afterDenial?: boolean) => Promise<boolean>,
) {
  const forbiddenRef = useRef(onForbidden);
  forbiddenRef.current = onForbidden;
  const snapshotRef = useRef(refreshSnapshot);
  snapshotRef.current = refreshSnapshot;
  const controllerRef = useRef<AbortController | null>(null);
  const [state, setState] = useState({ channelId, checking: false, error: null as string | null });

  const refresh = useCallback(
    async (afterDenial = false) => {
      if (controllerRef.current && !afterDenial) return;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      // A retry must not clear a previous failure until verification succeeds.
      setState((current) => ({
        channelId,
        checking: true,
        error: current.channelId === channelId ? current.error : null,
      }));
      try {
        if (snapshotRef.current) {
          if (!(await snapshotRef.current(afterDenial))) throw new Error('snapshot refresh failed');
        } else {
          await messagesApi.getHistory(channelId, { limit: 1 }, controller.signal);
        }
        if (!controller.signal.aborted) setState({ channelId, checking: false, error: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) forbiddenRef.current();
        setState({
          channelId,
          checking: false,
          error: 'No se pudo comprobar el acceso al canal. Reintentá antes de enviar.',
        });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [channelId],
  );

  useEffect(() => {
    const onForeground = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onForeground);
    document.addEventListener('visibilitychange', onForeground);
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
      window.removeEventListener('focus', onForeground);
      document.removeEventListener('visibilitychange', onForeground);
    };
  }, [refresh]);

  return {
    checking: state.channelId === channelId && state.checking,
    error: state.channelId === channelId ? state.error : null,
    refresh,
  };
}
