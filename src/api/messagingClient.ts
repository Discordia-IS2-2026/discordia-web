/**
 * URL para conectar el cliente de Socket.IO, siempre a traves del Gateway.
 * En desarrollo usamos el mismo origen: el proxy de Vite reenvia /socket.io al
 * Gateway, que valida el JWT y lo reenvia a discordia-messaging. En produccion
 * apuntamos a la URL publica del Gateway.
 */
export const getMessagingSocketUrl = (): string | undefined =>
  import.meta.env.DEV ? undefined : import.meta.env.VITE_API_URL?.replace(/\/$/, '');
