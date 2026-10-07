/**
 * UUID v4 compatible con web y React Native.
 * `crypto.randomUUID` no existe en todos los motores JS (ej: Hermes sin polyfill),
 * así que caemos a un generador RFC 4122 simple basado en Math.random.
 */
export function newUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}