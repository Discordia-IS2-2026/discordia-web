import { useCallback, useEffect, useState } from 'react';

import { ApiError, getUserErrorMessage, pushApi, useAuth } from '@discordia/core';
import type { PushSubscriptionBody } from '@discordia/core';

/**
 * - unsupported: el navegador no tiene Service Worker, PushManager o Notification
 *   (o no es un contexto seguro: https o localhost).
 * - checking: leyendo el estado inicial.
 * - denied: el usuario bloqueó las notificaciones para este sitio.
 * - off / on: este navegador está (o no) suscripto y el push está activado.
 */
export type PushStatus = 'unsupported' | 'checking' | 'denied' | 'off' | 'on';

export const SERVICE_WORKER_URL = '/sw.js';
/** Qué usuario suscribió este navegador: otro usuario no hereda sus push. */
export const PUSH_OWNER_KEY = 'discordia.push.owner';

export const DENIED_HELP =
  'Las notificaciones están bloqueadas para este sitio. Habilitalas desde el ícono de la barra de direcciones (candado o "Configuración del sitio") y volvé a intentar.';
const DISMISSED_HELP =
  'No se otorgó el permiso. Volvé a intentar y elegí "Permitir" cuando el navegador lo pida.';
const UNAVAILABLE_HELP = 'Las notificaciones push no están disponibles en este servidor.';
const LOGOUT_TIMEOUT_MS = 3000;

export const isPushSupported = (): boolean =>
  typeof window !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/** Clave VAPID (base64url) al formato que pide `pushManager.subscribe`. */
export const vapidKeyToUint8Array = (base64Url: string): Uint8Array<ArrayBuffer> => {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

// localStorage puede no estar (modo privado, cookies bloqueadas): nunca rompe.
const readOwner = (): string | null => {
  try {
    return window.localStorage.getItem(PUSH_OWNER_KEY);
  } catch {
    return null;
  }
};
const writeOwner = (userId: string | null): void => {
  try {
    if (userId) window.localStorage.setItem(PUSH_OWNER_KEY, userId);
    else window.localStorage.removeItem(PUSH_OWNER_KEY);
  } catch {
    // Sin storage solo se pierde el chequeo de dueño.
  }
};

/** La suscripción push actual de este navegador, sin registrar nada nuevo. */
const currentSubscription = async (): Promise<PushSubscription | null> => {
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return (await registration?.pushManager.getSubscription()) ?? null;
};

/**
 * Desuscribe este navegador y avisa al servidor (DELETE), para el logout. Best
 * effort y con timeout: nunca rechaza ni demora el cierre de sesión más de 3 s.
 */
export const unsubscribeThisBrowser = async (): Promise<void> => {
  if (!isPushSupported()) return;
  const work = (async () => {
    const subscription = await currentSubscription();
    writeOwner(null);
    if (!subscription) return;
    const { endpoint } = subscription;
    await subscription.unsubscribe();
    await pushApi.unsubscribe(endpoint);
  })().catch(() => undefined);
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, LOGOUT_TIMEOUT_MS))]);
};

const errorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError && error.status === 404) return UNAVAILABLE_HELP;
  if (error instanceof DOMException && error.name === 'NotAllowedError') return DENIED_HELP;
  return getUserErrorMessage(error, fallback);
};

export interface PushNotificationsState {
  status: PushStatus;
  /** Activando o desactivando. */
  isBusy: boolean;
  /** Mensaje accionable del último intento fallido (o la ayuda si está bloqueado). */
  error: string | null;
  /** Solo desde una acción del usuario: pide el permiso del navegador. */
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

/**
 * Estado y acciones del push web de este navegador. Nunca pide permiso por sí
 * solo: al montar solo lee (permiso, suscripción y preferencia del servidor).
 */
export function usePushNotifications(): PushNotificationsState {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const supported = isPushSupported();
  const [status, setStatus] = useState<PushStatus>(supported ? 'checking' : 'unsupported');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supported || !userId) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      if (Notification.permission === 'denied') {
        setStatus('denied');
        setError(DENIED_HELP);
        return;
      }
      try {
        const subscription = await currentSubscription();
        if (subscription && readOwner() !== userId) {
          // Suscripto por otra cuenta (por ejemplo, una sesión que expiró sin
          // logout): se suelta acá; el servidor la borra con el próximo 410.
          await subscription.unsubscribe().catch(() => false);
          writeOwner(null);
          if (!cancelled) setStatus('off');
          return;
        }
        const enabled = subscription
          ? (await pushApi.getPreferences(controller.signal)).enabled
          : false;
        if (!cancelled) setStatus(subscription && enabled ? 'on' : 'off');
      } catch {
        // Sin poder leer el estado se muestra apagado: activar lo vuelve a intentar.
        if (!cancelled) setStatus('off');
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [supported, userId]);

  const enable = useCallback(async () => {
    if (!supported || !userId) return;
    setIsBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') {
        setStatus('denied');
        setError(DENIED_HELP);
        return;
      }
      if (permission !== 'granted') {
        setError(DISMISSED_HELP);
        return;
      }
      await navigator.serviceWorker.register(SERVICE_WORKER_URL);
      const registration = await navigator.serviceWorker.ready;
      const { publicKey } = await pushApi.getVapidPublicKey();
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyToUint8Array(publicKey),
        }));
      await pushApi.subscribe(subscription.toJSON() as PushSubscriptionBody);
      await pushApi.setPreferences({ enabled: true });
      writeOwner(userId);
      setStatus('on');
    } catch (caughtError) {
      setError(errorMessage(caughtError, 'No se pudieron activar las notificaciones push.'));
    } finally {
      setIsBusy(false);
    }
  }, [supported, userId]);

  const disable = useCallback(async () => {
    if (!supported) return;
    setIsBusy(true);
    setError(null);
    try {
      // Primero la preferencia: aunque falle lo del navegador, no se manda nada más.
      await pushApi.setPreferences({ enabled: false });
      setStatus('off');
      const subscription = await currentSubscription();
      writeOwner(null);
      if (subscription) {
        const { endpoint } = subscription;
        await subscription.unsubscribe();
        await pushApi.unsubscribe(endpoint);
      }
    } catch (caughtError) {
      setError(errorMessage(caughtError, 'No se pudieron desactivar las notificaciones push.'));
    } finally {
      setIsBusy(false);
    }
  }, [supported]);

  return { status, isBusy, error, enable, disable };
}
