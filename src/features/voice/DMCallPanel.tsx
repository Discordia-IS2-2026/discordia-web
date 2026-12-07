import type { ReactNode } from 'react';

import {
  CameraIcon,
  ExpandIcon,
  HangUpIcon,
  MicIcon,
  ScreenShareIcon,
} from '../../components/voice/VoiceIcons';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import type { CallParticipant } from '../../voice/VoiceContext';
import { useVoice } from '../../voice/useVoice';
import { RoomParticipantTile } from './VoiceRoomTile';

interface DMCallPanelProps {
  /** Conversación directa que se está mirando. */
  conversationId?: string;
}

const control =
  'grid h-10 w-10 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50';

/**
 * La llamada privada dentro del chat con la otra persona, como en Discord: arriba del
 * historial se ven las dos tarjetas (quien habla, quien está silenciado) y los controles
 * (micrófono, cámara, pantalla, ampliar y colgar). Sin esto la llamada solo se veía en la
 * barra "Voz conectada" del panel de servidores.
 *
 * También muestra acá los avisos de la llamada ("rechazó la llamada", "ocupado"...), porque
 * en la pantalla de mensajes directos no está esa barra y el aviso se perdía.
 */
export function DMCallPanel({ conversationId }: DMCallPanelProps) {
  const voice = useVoice();
  const call = voice.activeCall;
  const inThisCall = Boolean(call && conversationId && call.conversationId === conversationId);
  const notice = voice.callNotice;
  const error = voice.error;
  if (!inThisCall && !notice && !error) return null;

  return (
    <div className="shrink-0 border-b border-white/5 bg-surface-sunken">
      {error && (
        <div
          className="mx-3 mt-2 flex items-start gap-2 rounded-lg bg-danger-500/10 p-2 text-xs text-danger-300 md:mx-6"
          role="alert"
        >
          <span className="flex-1">{error}</span>
          <IconButton
            icon="x"
            iconSize={14}
            label="Cerrar aviso de error"
            onClick={voice.dismissError}
          />
        </div>
      )}
      {notice && (
        <div
          className="mx-3 mt-2 flex items-start gap-2 rounded-lg bg-white/5 p-2 text-xs text-fg-muted md:mx-6"
          role="status"
        >
          <span className="flex-1">{notice}</span>
          <IconButton
            icon="x"
            iconSize={14}
            label="Cerrar aviso de llamada"
            onClick={voice.dismissCallNotice}
          />
        </div>
      )}
      {inThisCall && call && <ActiveCall />}
    </div>
  );
}

function ActiveCall() {
  const voice = useVoice();
  const call = voice.activeCall;
  if (!call) return null;

  const connected = voice.status === 'connected';
  const ringing = call.phase === 'ringing';
  const heading = ringing ? 'Llamando…' : connected ? 'Llamada en curso' : 'Conectando…';
  const leaveLabel = ringing && call.role === 'caller' ? 'Cancelar llamada' : 'Colgar';
  const warnings = [voice.micError, voice.cameraError, voice.screenError].filter(Boolean);

  // Mientras suena, el otro todavía no está en la sala: se muestra igual con su nombre.
  const peer: CallParticipant = voice.callParticipants.find((p) => !p.isLocal) ?? {
    identity: call.peer.id,
    name: call.peer.name,
    avatarUrl: call.peer.avatarUrl,
    isLocal: false,
    camera: null,
  };
  const me: CallParticipant = voice.callParticipants.find((p) => p.isLocal) ?? {
    identity: 'yo',
    name: 'Tú',
    avatarUrl: null,
    isLocal: true,
    camera: null,
  };

  const tile = (participant: CallParticipant) => {
    const muted = participant.isLocal
      ? voice.isMuted || voice.liveMuted[participant.identity] === true
      : voice.liveMuted[participant.identity] === true;
    return (
      <RoomParticipantTile
        className="h-36 sm:h-48"
        key={participant.identity}
        locallyMuted={voice.locallyMuted[participant.identity] === true}
        muted={muted}
        onToggleLocalMute={
          participant.isLocal ? undefined : () => voice.toggleLocalMute(participant.identity)
        }
        onVolumeChange={
          participant.isLocal
            ? undefined
            : (next) => voice.setLocalVolume(participant.identity, next)
        }
        volume={voice.localVolumes[participant.identity]}
        participant={participant}
        speaking={!muted && voice.speaking[participant.identity] === true}
      />
    );
  };

  return (
    <section aria-label="Llamada con la otra persona" className="px-3 pt-2 pb-3 md:px-6">
      <div className="mb-2 flex items-center gap-2">
        <span className={cx('relative', connected ? 'text-success-400' : 'text-warning-400')}>
          <Icon name="volume" size={16} />
          <span
            aria-hidden="true"
            className={cx(
              'absolute -top-1 -right-1 h-2 w-2 rounded-full',
              connected && !ringing ? 'animate-pulse bg-success-400' : 'bg-warning-400',
            )}
          />
        </span>
        <strong
          className={cx('text-xs', connected && !ringing ? 'text-success-300' : 'text-warning-300')}
        >
          {heading}
        </strong>
      </div>

      {warnings.map((warning) => (
        <p className="mb-2 text-[11px] text-warning-300" key={warning} role="status">
          {warning}
        </p>
      ))}

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {tile(peer)}
        {tile(me)}
      </div>

      <div className="mt-3 flex items-center justify-center gap-2">
        <CallControl
          active={voice.isMuted}
          disabled={!connected}
          label={voice.isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
          onClick={() => void voice.toggleMute()}
          pressed={voice.isMuted}
        >
          <MicIcon size={18} slashed={voice.isMuted} />
        </CallControl>
        <CallControl
          disabled={!connected}
          label={voice.isCameraOn ? 'Apagar cámara' : 'Encender cámara'}
          onClick={() => void voice.toggleCamera()}
          pressed={voice.isCameraOn}
          sharing={voice.isCameraOn}
        >
          <CameraIcon size={18} slashed={!voice.isCameraOn} />
        </CallControl>
        {/* Sin getDisplayMedia (navegadores móviles) no se ofrece: no funcionaría. */}
        {voice.canShareScreen && (
          <CallControl
            disabled={!connected}
            label={voice.isSharingScreen ? 'Dejar de compartir pantalla' : 'Compartir pantalla'}
            onClick={() => void voice.toggleScreenShare()}
            pressed={voice.isSharingScreen}
            sharing={voice.isSharingScreen}
          >
            <ScreenShareIcon size={18} slashed={voice.isSharingScreen} />
          </CallControl>
        )}
        <CallControl label="Ampliar la llamada" onClick={voice.openRoom} pressed={voice.isRoomOpen}>
          <ExpandIcon size={18} />
        </CallControl>
        <button
          aria-label={leaveLabel}
          className={cx(control, 'bg-danger-500 text-white hover:bg-danger-400')}
          onClick={() => void voice.leave()}
          title={leaveLabel}
          type="button"
        >
          <HangUpIcon size={18} />
        </button>
      </div>
    </section>
  );
}

interface CallControlProps {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  /** Micrófono silenciado: en rojo. */
  active?: boolean;
  /** Cámara o pantalla encendidas: en verde. */
  sharing?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function CallControl({
  label,
  pressed,
  disabled = false,
  active,
  sharing,
  onClick,
  children,
}: CallControlProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={pressed}
      className={cx(
        control,
        active
          ? 'bg-danger-500/15 text-danger-400'
          : sharing
            ? 'bg-success-500/15 text-success-400'
            : 'bg-white/5 text-fg-muted hover:text-fg',
      )}
      data-active={active || sharing || undefined}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}
