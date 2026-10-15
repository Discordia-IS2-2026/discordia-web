/**
 * URL del socket de presencia de voz segun el entorno.
 *
 * - Desarrollo: `undefined` => Socket.IO conecta al MISMO origen (localhost:5173) y el proxy de
 *   Vite reenvia /voice-socket al gateway (ver vite.config.ts).
 * - Produccion (sitio estatico en Render): NO hay proxy, y "mismo origen" seria el dominio del
 *   sitio web, donde no hay ningun socket. Hay que apuntar directo al GATEWAY, que autentica
 *   el upgrade y rutea /voice-socket hacia discordia-voice.
 */
export function resolveVoiceSocketUrl(isDev: boolean, apiUrl: string | undefined): string | undefined {
  if (isDev) return undefined;
  return apiUrl && apiUrl.length > 0 ? apiUrl.replace(/\/$/, '') : undefined;
}
