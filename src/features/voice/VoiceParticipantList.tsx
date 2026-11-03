import type { VoiceParticipant } from '@discordia/core';

import { MicIcon } from '../../components/voice/VoiceIcons';
import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';

interface VoiceParticipantListProps {
  participants: VoiceParticipant[];
  /** Estado de microfono en vivo (solo existe para el canal al que estoy conectado). */
  liveMuted?: Record<string, boolean>;
  /** Quien habla ahora (solo existe para el canal al que estoy conectado). */
  speaking?: Record<string, boolean>;
  /** Quien comparte pantalla, en vivo desde el SFU (solo para el canal al que estoy conectado). */
  liveStreaming?: Record<string, boolean>;
  /** Abre la pantalla de quien comparte (solo en el canal al que estoy conectado). */
  onWatchScreen?: (userId: string) => void;
}

/**
 * Quienes estan conectados a un canal de voz, debajo del canal en la lista.
 *
 * El icono de "silenciado" sale SOLO de datos en vivo del SFU (liveMuted). El snapshot de
 * presencia trae `muted` tal como estaba al suscribirse y despues nadie lo actualiza: para
 * quien no esta en la llamada quedaba clavado en "silenciado" (alguien que recien entra no
 * tiene pista de microfono todavia). Mostrar un dato viejo es peor que no mostrar nada.
 *
 * "EN VIVO" (comparte pantalla) SI puede salir de la presencia: los deltas
 * voice:stream_started/stopped lo mantienen al dia. En el canal activo manda el dato del SFU
 * y el badge es un boton para ver esa pantalla.
 */
export function VoiceParticipantList({
  participants,
  liveMuted,
  speaking,
  liveStreaming,
  onWatchScreen,
}: VoiceParticipantListProps) {
  if (participants.length === 0) return null;

  return (
    <ul aria-label="Participantes conectados" className="mb-1 ml-8 space-y-0.5">
      {participants.map((participant) => {
        const muted = liveMuted?.[participant.userId] === true;
        const isSpeaking = !muted && speaking?.[participant.userId] === true;
        const isStreaming = liveStreaming
          ? liveStreaming[participant.userId] === true
          : participant.streaming === true;
        return (
          <li
            className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-fg-muted"
            data-speaking={isSpeaking ? 'true' : undefined}
            key={participant.userId}
          >
            <Avatar
              className={cx(
                'h-6 w-6 rounded-full text-[10px] transition-shadow',
                isSpeaking && 'ring-2 ring-success-400',
              )}
              id={participant.userId}
              name={participant.name}
              size="sm"
              src={participant.avatarUrl}
            />
            <span className={cx('min-w-0 flex-1 truncate', isSpeaking && 'text-fg')}>
              {participant.name}
            </span>
            {isStreaming &&
              (onWatchScreen ? (
                // En mi canal, "EN VIVO" abre su pantalla (por ejemplo, después de cerrarla).
                <button
                  aria-label={`Ver pantalla de ${participant.name}`}
                  className="rounded bg-danger-500 px-1.5 text-[9px] font-black text-fg"
                  onClick={() => onWatchScreen(participant.userId)}
                  title={`Ver pantalla de ${participant.name}`}
                  type="button"
                >
                  EN VIVO
                </button>
              ) : (
                <span
                  aria-label="Compartiendo pantalla"
                  className="rounded bg-danger-500 px-1.5 text-[9px] font-black text-fg"
                  role="img"
                >
                  EN VIVO
                </span>
              ))}
            {muted && (
              <span aria-label="Micrófono silenciado" className="text-danger-400" role="img">
                <MicIcon size={14} slashed />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
