import type { VoiceParticipant } from '@discordia/core';

import { MicIcon } from './VoiceIcons';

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
    <ul aria-label="Participantes conectados" className="voice-participants">
      {participants.map((participant) => {
        const muted = liveMuted?.[participant.userId] === true;
        const isSpeaking = !muted && speaking?.[participant.userId] === true;
        const isStreaming = liveStreaming
          ? liveStreaming[participant.userId] === true
          : participant.streaming === true;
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
            {isStreaming &&
              (onWatchScreen ? (
                // En mi canal, "EN VIVO" abre su pantalla (por ejemplo, despues de cerrarla).
                <button
                  aria-label={`Ver pantalla de ${participant.name}`}
                  className="voice-participant-live voice-participant-live-button"
                  onClick={() => onWatchScreen(participant.userId)}
                  title={`Ver pantalla de ${participant.name}`}
                  type="button"
                >
                  EN VIVO
                </button>
              ) : (
                <span aria-label="Compartiendo pantalla" className="voice-participant-live" role="img">
                  EN VIVO
                </span>
              ))}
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
