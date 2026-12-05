import type { IconName } from '../../ui/Icon';

/** Título e ícono de la cabecera según dónde se está. */
export function headerFor(
  pathname: string,
  serverName: string | undefined,
  channelName: string | undefined,
): { title: string; icon: IconName } {
  if (pathname === '/status') return { title: 'Estado de la plataforma', icon: 'shield' };
  if (channelName) return { title: channelName, icon: 'hash' };
  if (pathname.startsWith('/servers/')) return { title: serverName ?? 'Servidor', icon: 'hash' };
  if (pathname.startsWith('/invite/') || pathname.startsWith('/friend-invite/'))
    return { title: 'Invitación', icon: 'users' };
  if (pathname.startsWith('/settings')) return { title: 'Ajustes de la cuenta', icon: 'settings' };
  if (pathname.startsWith('/points')) return { title: 'Puntos', icon: 'coins' };
  if (pathname.startsWith('/premium/')) return { title: 'Discordia Premium', icon: 'diamond' };
  return { title: 'Discordia', icon: 'message' };
}
