import { useContext } from 'react';
import { useNavigate } from 'react-router-dom';

import { usePresenceControls } from '@discordia/core';
import type { PresenceChoice } from '@discordia/core';

import { LogoutButton } from '../../components/LogoutButton';
import { ACCOUNT_SECURITY_PATH } from '../../routes/paths';
import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { IconButton } from '../../ui/IconButton';
import { VoiceContext } from '../../voice/VoiceContext';
import { useCurrentUser } from '../profile/useCurrentUser';

const presenceOf: Record<PresenceChoice, { presence: Presence; label: string }> = {
  auto: { presence: 'online', label: 'En línea' },
  dnd: { presence: 'dnd', label: 'No molestar' },
  invisible: { presence: 'offline', label: 'Invisible' },
};

/**
 * Pie de los paneles laterales: quién sos (abre el perfil), micrófono de la
 * llamada en curso, ajustes de la cuenta y cerrar sesión.
 */
export function UserPanel({ onOpenProfile }: { onOpenProfile: () => void }) {
  const { user, avatarUrl } = useCurrentUser();
  const { choice } = usePresenceControls();
  // Sin <VoiceProvider> (paneles sueltos) no hay llamada: el micrófono queda deshabilitado.
  const voice = useContext(VoiceContext);
  const navigate = useNavigate();
  if (!user) return null;
  const status = presenceOf[choice];
  const inCall = voice?.status === 'connected';

  return (
    <div className="flex h-user-panel shrink-0 items-center gap-1 border-t border-white/5 bg-surface-sunken px-2">
      <button
        aria-label={`Ver perfil de ${user.name}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1 text-left transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary-300"
        onClick={onOpenProfile}
        type="button"
      >
        <Avatar
          className="rounded-avatar-sm"
          id={user.id}
          name={user.name}
          presence={status.presence}
          presenceRing="border-surface-sunken"
          size="sm"
          src={avatarUrl}
          tone="tone-self"
        />
        <span className="min-w-0">
          <span className="block truncate text-xs font-bold">{user.name}</span>
          <span className="block text-[10px] text-fg-subtle">{status.label}</span>
        </span>
      </button>
      <IconButton
        aria-pressed={inCall ? voice?.isMuted : undefined}
        disabled={!inCall}
        icon={inCall && voice?.isMuted ? 'micOff' : 'mic'}
        iconSize={18}
        label={
          inCall
            ? voice.isMuted
              ? 'Activar micrófono'
              : 'Silenciar micrófono'
            : 'Micrófono (sin llamada)'
        }
        onClick={() => void voice?.toggleMute()}
        variant="soft"
      />
      <IconButton
        icon="settings"
        iconSize={18}
        label="Ajustes de la cuenta"
        onClick={() => navigate(ACCOUNT_SECURITY_PATH)}
        variant="soft"
      />
      <LogoutButton className="rounded-lg p-1.5 text-fg-muted hover:bg-white/5 hover:text-danger-400" />
    </div>
  );
}
