import type { VoiceParticipant } from '@discordia/core';

import { MicIcon } from './VoiceIcons';

interface VoiceParticipantListProps {
  participants: VoiceParticipant[];
  /** Estado de microfono en vivo (solo existe para el canal al que estoy conectado). */
  liveMuted?: Record<string, boolean>;
}

/**
 * Quienes estan conectados a un canal de voz, debajo del canal en la lista.
 * Si hay datos en vivo (liveMuted) se prefieren a los del snapshot, que solo se actualiza
 * al (re)suscribirse.
 */
export function VoiceParticipantList({ participants, liveMuted }: VoiceParticipantListProps) {
  if (participants.length === 0) return null;

  return (
    <ul aria-label="Participantes conectados" className="voice-participants">
      {participants.map((participant) => {
        const muted = liveMuted?.[participant.userId] ?? participant.muted;
        return (
          <li className="voice-participant" key={participant.userId}>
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
