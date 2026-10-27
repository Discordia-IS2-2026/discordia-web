import { useEffect, useRef } from 'react';

import { useVoice } from '../../voice/useVoice';
import type { CallParticipant } from '../../voice/VoiceContext';
import { MicIcon } from './VoiceIcons';

/**
 * Cuadricula de video del canal de voz, como en Discord: una tarjeta por cada persona de la
 * llamada. Con la camara encendida muestra el video; si no, su avatar. Se superpone arriba del
 * area de mensajes, sin empujarla. Aparece cuando alguien tiene la camara encendida y desaparece
 * cuando se apagan todas (CA2).
 */
export function CameraGrid() {
  const { cameraShares, callParticipants, liveMuted, speaking } = useVoice();
  if (cameraShares.length === 0) return null;

  // El ancla no ocupa espacio: la cuadricula se superpone arriba del chat sin empujarlo ni
  // mover el campo de escribir.
  return (
    <div className="camera-grid-anchor">
      <section aria-label="Cámaras" className="camera-grid">
        {callParticipants.map((participant) => {
          const muted = liveMuted[participant.identity] === true;
          return (
            <ParticipantTile
              isSpeaking={!muted && speaking[participant.identity] === true}
              isMuted={muted}
              key={participant.identity}
              participant={participant}
            />
          );
        })}
      </section>
    </div>
  );
}

interface ParticipantTileProps {
  participant: CallParticipant;
  isMuted: boolean;
  isSpeaking: boolean;
}

/** Una tarjeta: el <video> de su camara, o su avatar. LiveKit le enchufa la pista al montar. */
function ParticipantTile({ participant, isMuted, isSpeaking }: ParticipantTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const track = participant.camera?.track;

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  const label = participant.isLocal ? 'Tú' : participant.name;
  return (
    <figure
      className={`camera-tile${isSpeaking ? ' speaking' : ''}`}
      data-speaking={isSpeaking ? 'true' : undefined}
    >
      {track ? (
        <video
          aria-label={participant.isLocal ? 'Tu cámara' : `Cámara de ${participant.name}`}
          autoPlay
          className={`camera-video${participant.isLocal ? ' mirrored' : ''}`}
          muted
          playsInline
          ref={videoRef}
        />
      ) : (
        <div className="camera-avatar-wrap">
          {participant.avatarUrl ? (
            <img alt="" className="camera-avatar" src={participant.avatarUrl} />
          ) : (
            <span aria-hidden="true" className="camera-avatar camera-avatar-initial">
              {participant.name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
      )}
      <figcaption>
        {isMuted && <MicIcon size={14} slashed />}
        <span>{label}</span>
      </figcaption>
    </figure>
  );
}
