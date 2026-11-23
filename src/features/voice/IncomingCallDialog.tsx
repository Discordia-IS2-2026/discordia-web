import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { resolveCallRingtone, useSoundPreferences } from '@discordia/core';

import { HangUpIcon } from '../../components/voice/VoiceIcons';
import { playRingtone } from '../../sounds/soundPlayer';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { useVoice } from '../../voice/useVoice';

/**
 * Aviso de llamada privada entrante, sobre toda la app (CA1): quien llama, y Atender / Rechazar.
 * Suena mientras esta abierto. Se cierra al atender, rechazar, o cuando el servidor avisa que la
 * llamada termino (la cortaron, no atendi a tiempo, o la atendi desde otro dispositivo).
 * Al atender lleva al chat con quien llama, que es donde se ve la llamada.
 */
export function IncomingCallDialog() {
  const { incomingCall, acceptCall, rejectCall } = useVoice();
  const navigate = useNavigate();
  const callId = incomingCall?.id;
  // El tono elegido en Ajustes > Sonidos, desde el segundo elegido.
  const { preferences } = useSoundPreferences();
  const { sound, startSeconds } = resolveCallRingtone(preferences);

  useEffect(() => {
    if (!callId) return;
    return playRingtone(sound, startSeconds);
    // Cambiar el tono en medio de una llamada no la vuelve a hacer sonar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  if (!incomingCall) return null;
  const { caller } = incomingCall;

  return (
    <div
      aria-label={`Llamada entrante de ${caller.name}`}
      aria-live="assertive"
      className="fixed top-4 right-4 left-4 z-[60] mx-auto flex max-w-sm animate-toast-in items-center gap-3 rounded-composer border border-success-400/30 bg-surface-raised p-4 shadow-2xl sm:left-auto sm:mx-0"
      role="alertdialog"
    >
      <Avatar id={caller.id} name={caller.name} size="md" src={caller.avatarUrl} />
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-sm">{caller.name}</strong>
        <span className="block text-xs text-fg-subtle">Llamada de voz entrante…</span>
      </span>
      <button
        aria-label={`Rechazar la llamada de ${caller.name}`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-500 text-fg transition-colors hover:bg-danger-400 focus-visible:outline-2 focus-visible:outline-primary-300"
        onClick={() => void rejectCall()}
        title="Rechazar"
        type="button"
      >
        <HangUpIcon size={18} />
      </button>
      <button
        aria-label={`Atender la llamada de ${caller.name}`}
        autoFocus
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-500 text-surface-base transition-colors hover:bg-success-400 focus-visible:outline-2 focus-visible:outline-primary-300"
        onClick={() => {
          // Como en Discord: al atender, se abre el chat con quien llama, donde está la llamada.
          navigate(`/messages/${incomingCall.conversationId}`);
          void acceptCall();
        }}
        title="Atender"
        type="button"
      >
        <Icon name="phone" size={18} />
      </button>
    </div>
  );
}
