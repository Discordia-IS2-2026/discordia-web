// Service Worker de Discordia: solo notificaciones push (sin caché offline).
// Vite lo sirve tal cual desde la raíz (/sw.js), así su scope es toda la app.
// Payload: discordia-notifications docs/contracts/push-notifications.md
//   { type, title, body, tag, url, ...ids }
// `call` (llamada privada entrante) además trae callId, conversationId y expiresAt.
// `ownership_transfer` (kind request|accepted|rejected) trae serverId y transferId; su
// url ya lleva ?ownershipTransfers=open en una solicitud (AppShell abre el modal) y
// el tag agrupa las solicitudes en una sola notificación.

const ICON = '/notification-icon.png';

// Toma el control apenas se instala, así una versión nueva no espera a que se
// cierren todas las pestañas y las abiertas quedan controladas (para navigate()).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** Ventanas de la app abiertas en este navegador (incluidas las que no controla todavía). */
const appWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

/** Solo rutas de la app: una url que no empiece con "/" se ignora y abre la raíz. */
const appUrl = (url) =>
  new URL(typeof url === 'string' && url.startsWith('/') ? url : '/', self.location.origin).href;

/**
 * Mención o mensaje de un canal: suma el mensaje a la url como `threadMessage`. Si
 * el canal es un hilo, la app abre su canal padre con el hilo y hace scroll a ese
 * mensaje; en un canal normal se ignora.
 */
const notificationUrl = (payload) => {
  const { url, type, messageId } = payload;
  if (typeof url !== 'string' || typeof messageId !== 'string') return url;
  if (type !== 'mention' && type !== 'message') return url;
  const withMessage = new URL(url, self.location.origin);
  withMessage.searchParams.set('threadMessage', messageId);
  return withMessage.pathname + withMessage.search;
};

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    payload = null;
  }
  if (!payload || typeof payload.title !== 'string') return;

  const isCall = payload.type === 'call';
  // Una llamada que ya dejó de sonar (el push llegó tarde) no se muestra.
  if (isCall && Date.parse(payload.expiresAt) <= Date.now()) return;

  event.waitUntil(
    appWindows().then((windows) => {
      // El usuario ya está mirando la app: los indicadores en vivo alcanzan.
      const isWatching = windows.some((win) => win.visibilityState === 'visible' && win.focused);
      if (isWatching) return undefined;
      return self.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        // Con el mismo tag, una notificación nueva reemplaza a la anterior y vuelve a avisar.
        renotify: Boolean(payload.tag),
        // Una llamada no se descarta sola a los pocos segundos: queda hasta que la toquen.
        requireInteraction: isCall,
        icon: ICON,
        data: { url: notificationUrl(payload) },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = appUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    appWindows().then(async (windows) => {
      const win = windows.find((candidate) => candidate.focused) || windows[0];
      if (!win) return self.clients.openWindow(url);
      await win.focus();
      try {
        // navigate() solo anda en ventanas que controla este Service Worker.
        await win.navigate(url);
      } catch {
        await self.clients.openWindow(url);
      }
      return undefined;
    }),
  );
});
