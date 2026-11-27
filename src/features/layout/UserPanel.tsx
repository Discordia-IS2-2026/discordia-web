import { useContext } from 'react';
import { useNavigate } from 'react-router-dom';

import { usePresenceControls } from '@discordia/core';
import type { PresenceChoice } from '@discordia/core';

import { LogoutButton } from '../../components/LogoutButton';
import { ACCOUNT_SECURITY_PATH } from '../../routes/paths';
import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { usePremium } from '../premium/PremiumContext';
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
  const { isPremium, openPremium } = usePremium();
  if (!user) return null;
  const status = presenceOf[choice];
  const inCall = voice?.status === 'connected';

  return (
    <div className="box-content flex h-user-panel shrink-0 items-center gap-1 border-t border-white/5 bg-surface-sunken px-2 pb-[env(safe-area-inset-bottom)]">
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
        // Aislado temporalmente: no puede publicar audio (ver VoiceStatusBar).
        disabled={!inCall || voice?.canPublish === false}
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
      <button
        aria-label={isPremium ? 'Premium activo' : 'Premium'}
        className={cx(
          'shrink-0 rounded-lg p-1.5 transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary-300',
          isPremium ? 'text-premium-400 hover:text-premium-200' : 'text-fg-muted hover:text-fg',
        )}
        data-premium-entry="user-panel"
        onClick={openPremium}
        title={isPremium ? 'Premium activo' : 'Premium'}
        type="button"
      >
        <Icon name="diamond" size={18} />
      </button>
      <IconButton
        icon="gift"
        iconSize={18}
        label="Tienda de puntos"
        onClick={() => navigate('/points')}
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
