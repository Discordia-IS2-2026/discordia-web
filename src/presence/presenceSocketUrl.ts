/**
 * URL del socket de presencia de usuario según el entorno. Mismo criterio que el socket de voz:
 *
 * - Desarrollo: `undefined` => Socket.IO conecta al MISMO origen y el proxy de Vite reenvía
 *   /presence-socket al gateway (ver vite.config.ts).
 * - Producción (sitio estático, sin proxy): apuntar directo al GATEWAY, que autentica el
 *   upgrade y rutea /presence-socket hacia discordia-presence.
 */
export function resolvePresenceSocketUrl(isDev: boolean, apiUrl: string | undefined): string | undefined {
  if (isDev) return undefined;
  return apiUrl && apiUrl.length > 0 ? apiUrl.replace(/\/$/, '') : undefined;
}
