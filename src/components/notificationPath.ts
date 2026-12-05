import type { ChannelPlace } from '@discordia/core';

const enc = encodeURIComponent;

/**
 * A dónde lleva tocar una notificación de un canal o hilo (rutas de
 * src/routes/AppRoutes.tsx):
 * - un hilo: su canal padre con el hilo abierto y scroll al mensaje;
 * - un canal: el canal, como siempre;
 * - sin resolver todavía (o un hilo que no se pudo resolver): la ruta del id con el
 *   mensaje; ServerPage la resuelve (hilo → padre con el hilo; si no, el servidor).
 */
export function notificationPath(
  serverId: string,
  channelId: string,
  messageId: string,
  place: ChannelPlace | undefined,
): string {
  const server = `/servers/${enc(serverId)}`;
  if (place?.kind === 'thread') {
    return `${server}/channels/${enc(place.parentChannelId)}?thread=${enc(channelId)}&threadMessage=${enc(messageId)}`;
  }
  if (place?.kind === 'channel') return `${server}/channels/${enc(channelId)}`;
  return `${server}/channels/${enc(channelId)}?threadMessage=${enc(messageId)}`;
}

/**
 * A dónde lleva un aviso de transferencia de propiedad (historial o push):
 * - una solicitud pendiente: el servidor con el modal de transferencias abierto
 *   (AppShell lee `?ownershipTransfers=open` y lo saca de la URL);
 * - una solicitud ya resuelta o un resultado (aceptada/rechazada): solo el servidor.
 */
export function ownershipNotificationPath(item: {
  kind: 'request' | 'accepted' | 'rejected';
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  serverId: string;
}): string {
  const server = `/servers/${enc(item.serverId)}`;
  return item.kind === 'request' && item.status === 'PENDING'
    ? `${server}?ownershipTransfers=open`
    : server;
}
