import type { VoiceParticipant } from '@discordia/core';

import { MicIcon } from './VoiceIcons';

interface VoiceParticipantListProps {
  participants: VoiceParticipant[];
  /** Estado de microfono en vivo (solo existe para el canal al que estoy conectado). */
  liveMuted?: Record<string, boolean>;
  /** Quien habla ahora (solo existe para el canal al que estoy conectado). */
  speaking?: Record<string, boolean>;
}

/**
 * Quienes estan conectados a un canal de voz, debajo del canal en la lista.
 *
 * El icono de "silenciado" sale SOLO de datos en vivo del SFU (liveMuted). El snapshot de
 * presencia trae `muted` tal como estaba al suscribirse y despues nadie lo actualiza: para
 * quien no esta en la llamada quedaba clavado en "silenciado" (alguien que recien entra no
 * tiene pista de microfono todavia). Mostrar un dato viejo es peor que no mostrar nada.
 */
export function VoiceParticipantList({ participants, liveMuted, speaking }: VoiceParticipantListProps) {
  if (participants.length === 0) return null;

  return (
    <ul aria-label="Participantes conectados" className="voice-participants">
      {participants.map((participant) => {
        const muted = liveMuted?.[participant.userId] === true;
        const isSpeaking = !muted && speaking?.[participant.userId] === true;
        return (
          <li
            className={`voice-participant${isSpeaking ? ' voice-participant-speaking' : ''}`}
            data-speaking={isSpeaking ? 'true' : undefined}
            key={participant.userId}
          >
            {participant.avatarUrl ? (
              <img alt="" className="voice-participant-avatar" src={participant.avatarUrl} />
            ) : (
              <span aria-hidden="true" className="voice-participant-avatar voice-participant-initial">
                {participant.name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="voice-participant-name">{participant.name}</span>
            {muted && (
              <span aria-label="Micrófono silenciado" className="voice-participant-muted" role="img">
                <MicIcon size={14} slashed />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
