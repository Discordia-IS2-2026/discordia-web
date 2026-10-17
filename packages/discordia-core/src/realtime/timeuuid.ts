// Intervalos de 100 ns entre el inicio del calendario gregoriano (1582-10-15)
// y el epoch Unix: el offset de los UUID v1.
const GREGORIAN_TO_UNIX_100NS = 0x01b21dd213814000n;

const TIMEUUID = /^([0-9a-f]{8})-([0-9a-f]{4})-1([0-9a-f]{3})-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Milisegundos Unix embebidos en un timeuuid (UUID v1, los messageId de
 * discordia-messaging). Es el momento del mensaje según el servidor, no el
 * reloj del cliente. null si no es un UUID v1.
 */
export function timeuuidToMillis(id: string): number | null {
  const match = TIMEUUID.exec(id);
  if (!match) return null;
  const [, timeLow, timeMid, timeHigh] = match;
  const ticks =
    (BigInt(`0x${timeHigh}`) << 48n) | (BigInt(`0x${timeMid}`) << 32n) | BigInt(`0x${timeLow}`);
  return Number((ticks - GREGORIAN_TO_UNIX_100NS) / 10_000n);
}
