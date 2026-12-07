import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';

import type { CallParticipant, ScreenShare } from '../../voice/VoiceContext';
import { CameraIcon, MicIcon, SpeakerIcon } from '../../components/voice/VoiceIcons';
import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { DEFAULT_VOLUME } from '../../voice/voiceVolume';
import { VolumeControl } from './VolumeControl';

interface RoomParticipantTileProps {
  participant: CallParticipant;
  /** Microfono silenciado EN VIVO (solo existe para el canal conectado). */
  muted: boolean;
  speaking: boolean;
  /** Lo silencie localmente: yo no lo oigo (los demas si). */
  locallyMuted?: boolean;
  /** Silencia o reactiva localmente a esta persona. No se ofrece para uno mismo. */
  onToggleLocalMute?: () => void;
  /** Cuanto la oigo, de 0 a 1 (100% por defecto). */
  volume?: number;
  /** Cambia cuanto oigo a esta persona. No se ofrece para uno mismo. */
  onVolumeChange?: (volume: number) => void;
  /** Version chica para la columna lateral de la sala. */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Tarjeta de una persona dentro de la sala de voz: su camara si la tiene encendida o su
 * avatar si no. El nombre y el estado van abajo, y a quien habla se le marca "HABLANDO".
 *
 * No decide el tamano: la cuadricula (o la columna lateral) le da la celda y el video se
 * adapta con object-cover, asi entran todos sin scroll.
 */
export function RoomParticipantTile({
  participant,
  muted,
  speaking,
  locallyMuted = false,
  onToggleLocalMute,
  volume = DEFAULT_VOLUME,
  onVolumeChange,
  compact = false,
  className,
  style,
}: RoomParticipantTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const track = participant.camera?.track;
  const label = participant.isLocal ? 'Tú' : participant.name;

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  const state = muted ? 'Micrófono silenciado' : track ? 'Cámara activa' : 'Cámara desactivada';

  return (
    <figure
      className={cx(
        'relative min-h-0 overflow-hidden rounded-2xl border bg-surface-sunken transition-shadow',
        speaking ? 'border-success-400 ring-2 ring-success-400' : 'border-white/10',
        className,
      )}
      data-speaking={speaking ? 'true' : undefined}
      style={style}
    >
      {track ? (
        <video
          aria-label={
            participant.isLocal ? 'Tu cámara en la sala' : `Cámara de ${participant.name}`
          }
          autoPlay
          className={cx('h-full w-full object-cover', participant.isLocal && '-scale-x-100')}
          data-mirrored={participant.isLocal || undefined}
          muted
          playsInline
          ref={videoRef}
        />
      ) : (
        <div className="relative grid h-full w-full place-items-center overflow-hidden bg-surface-panel">
          {/* Su foto (o su degradado) de fondo, agrandada y difuminada: la tarjeta no queda vacia. */}
          <div aria-hidden="true" className="absolute inset-0" data-avatar-backdrop="">
            {participant.avatarUrl ? (
              <img
                alt=""
                className="h-full w-full scale-125 object-cover opacity-55 blur-2xl"
                referrerPolicy="no-referrer"
                src={participant.avatarUrl}
              />
            ) : (
              <span className="block h-full w-full scale-125 bg-gradient-to-br from-primary-500/35 via-surface-panel to-secondary-500/35 blur-2xl" />
            )}
            <span className="absolute inset-0 bg-surface-base/35" />
          </div>
          <span
            className="relative rounded-[22px] border border-white/15 bg-black/30 p-1.5 shadow-2xl backdrop-blur-sm"
            data-avatar-chip=""
          >
            <Avatar
              id={participant.identity}
              name={participant.name}
              size={compact ? 'md' : 'lg'}
              src={participant.avatarUrl}
            />
          </span>
        </div>
      )}

      {!participant.isLocal && (onToggleLocalMute || onVolumeChange) && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
          {onVolumeChange && (
            <VolumeControl
              name={participant.name}
              onChange={onVolumeChange}
              variant="tile"
              volume={volume}
            />
          )}
          {onToggleLocalMute && (
            <button
              aria-label={
                locallyMuted
                  ? `Dejar de silenciar a ${participant.name}`
                  : `Silenciar a ${participant.name} (solo para ti)`
              }
              aria-pressed={locallyMuted}
              className={cx(
                'grid h-8 w-8 place-items-center rounded-lg backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
                locallyMuted
                  ? 'bg-danger-500/80 text-white'
                  : 'bg-black/40 text-white/80 hover:bg-black/60 hover:text-white',
              )}
              onClick={onToggleLocalMute}
              title={locallyMuted ? 'Volver a oírlo' : 'Silenciar solo para ti'}
              type="button"
            >
              <SpeakerIcon size={16} slashed={locallyMuted} />
            </button>
          )}
        </div>
      )}

      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-3 pt-8 pb-2.5">
        <span className="min-w-0">
          <strong className="block truncate text-xs font-bold text-white sm:text-sm">
            {label}
          </strong>
          {!compact && <span className="block truncate text-[11px] text-fg-muted">{state}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {speaking && (
            <span className="rounded-full bg-success-500 px-2 py-0.5 text-[9px] font-black text-surface-base">
              HABLANDO
            </span>
          )}
          {!locallyMuted && volume < DEFAULT_VOLUME && (
            <span className="text-[10px] font-bold tabular-nums text-primary-200">
              {Math.round(volume * 100)}%
            </span>
          )}
          {locallyMuted && (
            <span className="text-danger-300" role="img" aria-label="Silenciado solo para ti">
              <SpeakerIcon size={14} slashed />
            </span>
          )}
          {muted && (
            <span className="text-danger-300" role="img" aria-label="Micrófono silenciado">
              <MicIcon size={14} slashed />
            </span>
          )}
          {participant.isLocal && !track && (
            <span className="text-fg-muted" role="img" aria-label="Cámara desactivada">
              <CameraIcon size={14} slashed />
            </span>
          )}
        </span>
      </figcaption>
    </figure>
  );
}

/** <video> de una pantalla compartida. LiveKit le enchufa la pista y la suelta al desmontar. */
export function RoomScreenVideo({ share, label }: { share: ScreenShare; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    share.track.attach(element);
    return () => {
      share.track.detach(element);
    };
  }, [share.track]);

  // `muted`: el sonido de la pantalla (si lo hay) llega por su propia pista de audio.
  return (
    <video
      aria-label={label}
      autoPlay
      className="h-full w-full object-contain"
      muted
      playsInline
      ref={videoRef}
    />
  );
}
