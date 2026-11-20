import type { Socket } from 'socket.io-client';

import { refreshAccessToken } from '../api/client';
import { getStoredSession } from '../auth/authStorage';

// Margen para no reconectar con un token que vence en medio del handshake.
const EXPIRY_SKEW_MS = 30_000;

/**
 * Token más reciente: el que guardó la última renovación (api/client.ts) o, si no hay
 * sesión guardada, el que pasa el llamador. El estado de React no sirve solo: la
 * renovación escribe el storage pero no avisa a la pestaña que la hizo.
 */
export function latestAccessToken(fallback?: string | null): string | undefined {
  return getStoredSession()?.access_token ?? fallback ?? undefined;
}

/**
 * true si el JWT ya venció (o vence en menos de 30 s). Solo lee `exp`, no valida la
 * firma: es para decidir si vale la pena renovar. Si no se puede leer, se asume vencido.
 */
export function isAccessTokenExpired(token: string, now = Date.now()): boolean {
  const payload = token.split('.')[1];
  if (!payload || typeof atob !== 'function') return true;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const { exp } = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof exp !== 'number' || exp * 1000 - EXPIRY_SKEW_MS <= now;
  } catch {
    return true;
  }
}

export interface KeepSocketTokenFreshOptions {
  /**
   * Si el servidor rechaza el handshake (middleware), Socket.IO no reintenta solo
   * (`socket.active` queda en false). Con true, tras renovar el token se reconecta.
   * false para quien ya recrea el socket por su cuenta (UnreadProvider).
   */
  reconnectRejected?: boolean;
  /** Renovación del token. Inyectable para tests; por defecto el refresh single-flight. */
  refresh?: () => Promise<string | null>;
}

/**
 * Mantiene vigente el access token de un socket del gateway sin recrearlo:
 *
 * - En cada reintento usa el último token guardado (`auth.token` lo verifica el
 *   servicio, `?token=` lo verifica el gateway en el upgrade).
 * - Si la conexión falla con el token vencido, lo renueva con el refresh single-flight
 *   de api/client.ts. El gateway rechaza el upgrade con un 401 que el cliente solo ve
 *   como "websocket error"; sin esto, el socket reintenta cada 5 s para siempre.
 *
 * Devuelve la función que deja de escuchar. Llamarla ANTES de `socket.disconnect()`.
 */
export function keepSocketTokenFresh(
  socket: Socket,
  fallback: () => string | null | undefined,
  { reconnectRejected = true, refresh = refreshAccessToken }: KeepSocketTokenFreshOptions = {},
): () => void {
  // Los sockets falsos de los tests no tienen Manager.
  const manager = socket.io as Socket['io'] | undefined;
  if (!manager) return () => undefined;
  let disposed = false;

  const currentSocketToken = (): unknown =>
    typeof socket.auth === 'object' && socket.auth !== null ? socket.auth.token : undefined;

  const apply = (token: string) => {
    const auth = typeof socket.auth === 'object' && socket.auth !== null ? socket.auth : {};
    socket.auth = { ...auth, token };
    manager.opts.query = { ...(manager.opts.query ?? {}), token };
  };

  const retryIfRejected = () => {
    if (reconnectRejected && !disposed && !socket.active) socket.connect();
  };

  const onReconnectAttempt = () => {
    const token = latestAccessToken(fallback());
    if (token) apply(token);
  };

  const onConnectError = () => {
    const stored = latestAccessToken(fallback());
    if (stored && !isAccessTokenExpired(stored)) {
      // Otra pestaña (o un request HTTP) ya renovó: alcanza con usar ese token.
      if (stored !== currentSocketToken()) {
        apply(stored);
        retryIfRejected();
      }
      return;
    }
    void refresh().then((renewed) => {
      if (disposed || !renewed) return;
      apply(renewed);
      retryIfRejected();
    });
  };

  manager.on('reconnect_attempt', onReconnectAttempt);
  socket.on('connect_error', onConnectError);

  return () => {
    disposed = true;
    manager.off('reconnect_attempt', onReconnectAttempt);
    socket.off('connect_error', onConnectError);
  };
}
