import type { Message } from '../types/message';

/**
 * Puede eliminar mensajes de otros en el canal. `effectivePermissions` ya viene resuelto
 * por servers (rol, overrides, owner y ADMINISTRATOR). Messaging vuelve a validarlo.
 */
export const canManageMessages = (
  effectivePermissions: readonly string[] | null | undefined,
): boolean =>
  effectivePermissions?.some(
    (permission) => permission === 'MANAGE_MESSAGES' || permission === 'ADMINISTRATOR',
  ) ?? false;

/** Lo que se ve en lugar de un mensaje de canal eliminado. */
export const deletedMessageText = (message: Pick<Message, 'byModerator'>): string =>
  message.byModerator ? 'Mensaje eliminado por un moderador.' : 'Mensaje eliminado.';
