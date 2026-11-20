import type { ReactNode } from 'react';

import { memberTimeoutLabel, myTimeoutNotice, useMyMemberTimeout } from '@discordia/core';

import {
  CameraIcon,
  HangUpIcon,
  MicIcon,
  ScreenShareIcon,
} from '../../components/voice/VoiceIcons';
import { useServerName } from '../../state/ServerDirectoryContext';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { useVoice } from '../../voice/useVoice';

const control =
  'grid h-8 place-items-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50';

/**
 * "Voz conectada", arriba del panel de usuario: canal, silenciar el micrófono
 * (SCRUM-23), cámara, compartir pantalla y salir (SCRUM-22), y los errores.
 * Solo se ve con una conexión en curso o un error para informar.
 */
export function VoiceStatusBar() {
  const voice = useVoice();
  const serverName = useServerName(voice.activeChannel?.serverId ?? null);
  // Aislamiento temporal: el "hasta" sale de servers (el evento de LiveKit no lo trae).
  const timeout = useMyMemberTimeout(
    voice.activeChannel && !voice.activeCall
      ? (voice.activeChannel.serverId ?? undefined)
      : undefined,
  );
  if (voice.status === 'idle' && !voice.error && !voice.callNotice) return null;
  const connected = voice.status === 'connected';
  const publishBlocked = connected && !voice.canPublish;
  const blockedTitle = publishBlocked
    ? timeout.timedOutUntil
      ? memberTimeoutLabel(timeout.timedOutUntil)
      : 'Aislado temporalmente'
    : undefined;
  const blockedNotice = publishBlocked
    ? timeout.timedOutUntil
      ? myTimeoutNotice(timeout.timedOutUntil)
      : 'Estás aislado temporalmente. No podés hablar por voz.'
    : null;
  const call = voice.activeCall;
  // Llamada privada: "Llamando…" mientras suena, "Llamada en curso" cuando atendieron.
  const heading = call
    ? call.phase === 'ringing'
      ? 'Llamando…'
      : connected
        ? 'Llamada en curso'
        : 'Conectando…'
    : connected
      ? 'Voz conectada'
      : 'Conectando…';
  const leaveLabel = call
    ? call.phase === 'ringing' && call.role === 'caller'
      ? 'Cancelar llamada'
      : 'Colgar'
    : 'Salir del canal de voz';
  const cameraLabel = voice.isCameraOn ? 'Apagar cámara' : 'Encender cámara';
  const shareLabel = voice.isSharingScreen ? 'Dejar de compartir pantalla' : 'Compartir pantalla';
  const warnings = [voice.micError, voice.cameraError, voice.screenError].filter(Boolean);

  return (
    <div
      aria-label="Canal de voz"
      className="shrink-0 animate-card-in border-t border-white/5 bg-surface-sunken p-3"
      role="region"
    >
      {voice.error && (
        <div
          className="mb-2 flex items-start gap-2 rounded-lg bg-danger-500/10 p-2 text-xs text-danger-300"
          role="alert"
        >
          <span className="flex-1">{voice.error}</span>
          <IconButton icon="x" iconSize={14} label="Cerrar aviso" onClick={voice.dismissError} />
        </div>
      )}
      {voice.callNotice && (
        <div
          className="mb-2 flex items-start gap-2 rounded-lg bg-white/5 p-2 text-xs text-fg-muted"
          role="status"
        >
          <span className="flex-1">{voice.callNotice}</span>
          <IconButton
            icon="x"
            iconSize={14}
            label="Cerrar aviso de llamada"
            onClick={voice.dismissCallNotice}
          />
        </div>
      )}
      {voice.status !== 'idle' && voice.activeChannel && (
        <>
          <div className="mb-2 flex items-center gap-2">
            <span className={cx('relative', connected ? 'text-success-400' : 'text-warning-400')}>
              <Icon name="volume" />
              <span
                aria-hidden="true"
                className={cx(
                  'absolute -top-1 -right-1 h-2 w-2 rounded-full',
                  connected ? 'animate-pulse bg-success-400' : 'bg-warning-400',
                )}
              />
            </span>
            <span className="min-w-0 flex-1">
              <strong
                className={cx('block text-xs', connected ? 'text-success-300' : 'text-warning-300')}
              >
                {heading}
              </strong>
              <button
                aria-label={`Abrir la sala de voz de ${voice.activeChannel.name}`}
                className="group flex max-w-full items-center gap-1 text-left text-[10px] text-fg-subtle transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
                onClick={voice.openRoom}
                title="Abrir la sala de voz"
                type="button"
              >
                <span className="truncate">
                  {voice.activeChannel.name}
                  {serverName && ` / ${serverName}`}
                </span>
                <Icon
                  className="shrink-0 -rotate-90 text-fg-faint transition-transform group-hover:translate-x-0.5"
                  name="chevron"
                  size={12}
                />
              </button>
            </span>
          </div>
          {blockedNotice && (
            <p className="mb-2 text-[11px] text-warning-300" data-voice-timeout="" role="status">
              {blockedNotice}
            </p>
          )}
          {warnings.map((warning) => (
            <p className="mb-2 text-[11px] text-warning-300" key={warning} role="status">
              {warning}
            </p>
          ))}
          <div className={cx('grid gap-2', voice.canShareScreen ? 'grid-cols-4' : 'grid-cols-3')}>
            <VoiceControl
              active={voice.isMuted}
              disabled={!connected || publishBlocked}
              label={voice.isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
              title={blockedTitle}
              onClick={() => void voice.toggleMute()}
              pressed={voice.isMuted}
            >
              <MicIcon size={18} slashed={voice.isMuted} />
            </VoiceControl>
            <VoiceControl
              disabled={!connected || publishBlocked}
              label={cameraLabel}
              title={blockedTitle}
              onClick={() => void voice.toggleCamera()}
              pressed={voice.isCameraOn}
              sharing={voice.isCameraOn}
            >
              <CameraIcon size={18} slashed={!voice.isCameraOn} />
            </VoiceControl>
            {/* Sin getDisplayMedia (navegadores móviles) no se ofrece: no funcionaría. */}
            {voice.canShareScreen && (
              <VoiceControl
                disabled={!connected || publishBlocked}
                label={shareLabel}
                title={blockedTitle}
                onClick={() => void voice.toggleScreenShare()}
                pressed={voice.isSharingScreen}
                sharing={voice.isSharingScreen}
              >
                <ScreenShareIcon size={18} slashed={voice.isSharingScreen} />
              </VoiceControl>
            )}
            <button
              aria-label={leaveLabel}
              className={cx(
                control,
                'bg-danger-500/15 text-danger-400 hover:bg-danger-500 hover:text-fg',
              )}
              onClick={() => void voice.leave()}
              title={leaveLabel}
              type="button"
            >
              <HangUpIcon size={18} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

interface VoiceControlProps {
  label: string;
  pressed: boolean;
  disabled: boolean;
  /** Micrófono silenciado: en rojo. */
  active?: boolean;
  /** Cámara o pantalla encendidas: en verde. */
  sharing?: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Tooltip; por defecto, el label (p. ej. "Aislado hasta las 18:30" si está deshabilitado). */
  title?: string;
}

function VoiceControl({
  label,
  title,
  pressed,
  disabled,
  active,
  sharing,
  onClick,
  children,
}: VoiceControlProps) {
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
      title={title ?? label}
      type="button"
    >
      {children}
    </button>
  );
}

/** Tarjeta flotante para pantallas chicas, donde el panel lateral está oculto. */
export function VoiceStatusCard() {
  const voice = useVoice();
  const serverName = useServerName(voice.activeChannel?.serverId ?? null);
  if (voice.status !== 'connected' || !voice.activeChannel) return null;
  return (
    <div className="pointer-events-auto mx-3 flex animate-toast-in items-center gap-3 rounded-composer border border-success-400/20 bg-surface-raised p-3 shadow-2xl lg:hidden">
      <span className="relative grid h-10 w-10 place-items-center rounded-xl bg-success-500/15 text-success-400">
        <Icon name="volume" />
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 h-2.5 w-2.5 animate-pulse rounded-full bg-success-400"
        />
      </span>
      <button
        aria-label={`Abrir la sala de voz de ${voice.activeChannel.name}`}
        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-primary-300"
        onClick={voice.openRoom}
        title="Abrir la sala de voz"
        type="button"
      >
        <span className="block truncate text-sm font-bold text-success-300">
          {voice.activeCall
            ? voice.activeCall.phase === 'ringing'
              ? 'Llamando…'
              : 'Llamada en curso'
            : 'Voz conectada'}
        </span>
        <span className="block truncate text-[11px] text-fg-subtle">
          {voice.activeChannel.name}
          {serverName && ` / ${serverName}`}
        </span>
      </button>
      <button
        aria-label={voice.activeCall ? 'Colgar' : 'Salir del canal de voz'}
        className="grid h-9 w-9 place-items-center rounded-xl bg-danger-500/15 text-danger-400"
        onClick={() => void voice.leave()}
        type="button"
      >
        <HangUpIcon size={18} />
      </button>
    </div>
  );
}
