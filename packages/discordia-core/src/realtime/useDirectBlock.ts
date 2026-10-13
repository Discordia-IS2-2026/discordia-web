import { useCallback, useEffect, useRef, useState } from 'react';
import { directMessagesApi } from '../api/directMessages';
import { getUserErrorMessage } from '../api/userError';

interface BlockState {
  scope: string;
  blocked: boolean | null;
  canSend: boolean | null;
  busy: boolean;
  error: string | null;
}

/** Manage the current user's recipient-owned block without optimistic updates. */
export function useDirectBlock(userId: string, actorId: string | undefined) {
  const recipientId = userId.toLowerCase();
  const scope = `${actorId?.toLowerCase()}:${recipientId}`;
  const enabled = Boolean(actorId && actorId.toLowerCase() !== recipientId);
  const [state, setState] = useState<BlockState>({
    scope,
    blocked: null,
    canSend: null,
    busy: enabled,
    error: null,
  });
  const [reloadKey, setReloadKey] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    pendingRef.current = false;
    setState((previous) =>
      previous.scope === scope
        ? { ...previous, busy: enabled, error: null }
        : { scope, blocked: null, canSend: null, busy: enabled, error: null },
    );
    if (enabled) {
      // Auth headers can throw synchronously if the session disappeared.
      void (async () => directMessagesApi.getBlock(recipientId, controller.signal))()
        .then((result) => {
          if (controller.signal.aborted) return;
          if (typeof result.blocked !== 'boolean' || typeof result.canSend !== 'boolean')
            throw new Error('invalid block state');
          setState({
            scope,
            blocked: result.blocked,
            canSend: result.canSend,
            busy: false,
            error: null,
          });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setState((previous) => ({
              ...previous,
              busy: false,
              canSend: previous.canSend === false ? false : null,
              error: getUserErrorMessage(error, 'No se pudo consultar el bloqueo.'),
            }));
          }
        });
    }
    return () => controller.abort();
  }, [enabled, recipientId, scope, reloadKey]);

  const current =
    state.scope === scope
      ? state
      : { scope, blocked: null, canSend: null, busy: enabled, error: null };
  const toggle = useCallback(async () => {
    const controller = controllerRef.current;
    if (
      !enabled ||
      state.scope !== scope ||
      state.blocked === null ||
      state.busy ||
      pendingRef.current ||
      !controller ||
      controller.signal.aborted
    )
      return false;
    const blocked = !state.blocked;
    pendingRef.current = true;
    setState((previous) => ({ ...previous, busy: true, error: null }));
    try {
      if (blocked) await directMessagesApi.block(recipientId, controller.signal);
      else await directMessagesApi.unblock(recipientId, controller.signal);
      if (!controller.signal.aborted) {
        setState({ scope, blocked, canSend: blocked ? false : null, busy: false, error: null });
        // Removing my block does not remove the other participant's block.
        if (!blocked) setReloadKey((key) => key + 1);
        return true;
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setState((previous) => ({
          ...previous,
          busy: false,
          error: getUserErrorMessage(
            error,
            blocked ? 'No se pudo bloquear al usuario.' : 'No se pudo desbloquear al usuario.',
          ),
        }));
      }
    } finally {
      if (!controller.signal.aborted) pendingRef.current = false;
    }
    return false;
  }, [enabled, recipientId, scope, state]);
  const reload = useCallback(() => {
    if (!pendingRef.current) setReloadKey((key) => key + 1);
  }, []);
  const markSendUnavailable = useCallback(() => {
    setState((previous) => (previous.scope === scope ? { ...previous, canSend: false } : previous));
    if (!pendingRef.current) setReloadKey((key) => key + 1);
  }, [scope]);
  return { ...current, enabled, toggle, reload, markSendUnavailable };
}
