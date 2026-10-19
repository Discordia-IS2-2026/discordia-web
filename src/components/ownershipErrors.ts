import { ApiError, getUserErrorMessage } from '@discordia/core';

/** `detail` de servers (ownership.service.ts) → texto para el usuario. */
const ownershipErrorMessages: Record<string, string> = {
  'ownership transfer is no longer pending':
    'La solicitud ya no está pendiente: fue cancelada, rechazada o aceptada.',
  'server owner has changed': 'El propietario del servidor cambió desde que se envió la solicitud.',
  'recipient is no longer a server member': 'El destinatario ya no es miembro del servidor.',
  'another ownership transfer is already pending':
    'Ya hay otra transferencia de propiedad pendiente en este servidor.',
  'recipient must be a current server member':
    'El destinatario tiene que ser miembro del servidor.',
  'recipientId must be different from the current owner':
    'No puedes transferirte la propiedad a ti mismo.',
  'only the server owner can transfer ownership':
    'Solo el propietario del servidor puede transferir la propiedad.',
  'only the intended recipient can accept the transfer':
    'Solo el destinatario puede aceptar la transferencia.',
  'only the intended recipient can reject the transfer':
    'Solo el destinatario puede rechazar la transferencia.',
  'only the server owner who initiated the transfer can cancel it':
    'Solo el propietario que envió la solicitud puede cancelarla.',
  'ownership transfer not found': 'La transferencia no existe.',
  'server not found': 'El servidor no existe.',
};

export function getOwnershipErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const translated = ownershipErrorMessages[error.message];
    if (translated) return translated;
  }
  return getUserErrorMessage(error, fallback);
}
